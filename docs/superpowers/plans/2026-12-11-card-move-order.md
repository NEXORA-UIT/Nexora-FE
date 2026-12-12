# Card Move Order Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans; thực hiện nối tiếp, review độc lập trước commit.

**Trạng thái:** FINAL v1.0 — đã duyệt và triển khai/review. Ngày 2026-12-12 người dùng yêu cầu bỏ kiểm thử bổ sung; Playwright được miễn, không đánh dấu PASS. Chốt commit local; chưa đủ điều kiện push toàn FE #12.
**Goal:** Kéo card vào đầu/giữa/cuối và reorder cùng cột lưu đúng thứ tự, giữ đúng sau reload.
**Architecture:** Frontend gửi insertion index theo Backend hiện có. Cập nhật local theo index, sau đó refresh snapshot để đồng bộ các position/updatedAt được server chuẩn hóa. Giữ CardMoveResult và rollback đã hoàn thành.
**Tech Stack:** React, TypeScript, dnd-kit, Vitest/Testing Library, Playwright.
**Spec:** [Card move order](../specs/2026-12-11-card-move-order-design.md).

## Ràng buộc

- Request position là index từ 0 trên cột đích không chứa card đang kéo; response/card position vẫn là số lưu trữ.
- Không đổi Backend, dependency hoặc business rule. Giữ enriched card data, per-card pending, rollback và GET-only checking.
- Happy path trên board không có search/filter; các kịch bản cạnh tranh phức tạp để sau.
- Không push/PR; review trước một commit local cho bản sửa này.

## File map và interfaces

- `src/hooks/useKanbanDnd.ts`: thay midpoint request bằng `finalIndex` của card trong finalLists; giữ tính toán preview hiện có. Success preview chèn theo index, giữ enriched data và pending placements khác; không sort toàn cột theo numeric position cũ.
- `src/hooks/board/useBoardCardMutations.ts`: success cập nhật board bằng remove-then-splice tại `payload.position`, giữ dữ liệu card hiện có. Gọi `reloadBoard` qua barrier sau success để nhận positions/updatedAt mới; không biến GET thất bại thành move thất bại hoặc replay PATCH. `handleStatusChange` gửi độ dài cột đích sau khi loại chính card.
- `src/types/kanban.ts:MoveCardInput`, `src/types/dto/card.dto.ts:MoveCardRequest`, `src/apis/card/card-core.api.ts:moveCard`: ghi rõ request index; wire fields giữ nguyên `{ targetListId, position, updatedAt }`, trả `Promise<KanbanCard>`. Không thay nghĩa `KanbanCard.position`.
- Callback giữ nguyên `onCommitMoveCard(cardId, payload): Promise<CardMoveResult> | CardMoveResult`; không thêm store/hook mới.
- Tests sửa: `src/hooks/__tests__/useKanbanDnd.test.tsx`, `src/hooks/board/__tests__/useBoardHooks.test.ts`, `src/apis/__tests__/card.api.test.ts`. Dùng `src/hooks/__tests__/useBoardDetail.test.ts` hiện có kiểm tra refresh/barrier không regression.
- Evidence: `docs/evidence/2026-12-11-card-move-order/`.

## Một phần triển khai

- [ ] Đọc spec được duyệt và ghi base HEAD vào evidence. Không thực thi trước khi duyệt.
- [ ] Viết/đổi tests: cột trống gửi index 0; [A,B] chèn C giữa gửi 1; đầu gửi 0; cuối gửi 2. Reorder [A,B,C] kéo C lên đầu gửi 0, A xuống cuối gửi 2; UI và request cùng thứ tự.
- [ ] Viết regression success normalization: server trả moved card với position trùng position cũ của card khác; local vẫn đúng index dự kiến, enriched data không mất, refresh lấy canonical order/updatedAt. Đổi Status gửi append index.
- [ ] Chạy RED và lưu log: `npm test -- --run --pool=forks src/hooks/__tests__/useKanbanDnd.test.tsx src/hooks/board/__tests__/useBoardHooks.test.ts src/apis/__tests__/card.api.test.ts`; xác nhận fail vì sai semantics vị trí, không chỉ vì fixture.
- [ ] Sửa request index, hai nơi cập nhật danh sách local và caller Status; nối success refresh qua mutation barrier hiện có. Không đổi tính toán wire/Backend ngoài những điểm trên.
- [ ] Chạy GREEN với ba file test trên và `src/hooks/__tests__/useBoardDetail.test.ts`; typecheck và ESLint/Prettier cho file thay đổi. Regression rollback card vẫn phải qua.
- [ ] Playwright trên board/card QA: chèn vào giữa, đầu, cuối; reorder lên/xuống cùng cột. Mỗi bước ghi thứ tự trước, payload index, HTTP result, thứ tự sau response và sau reload; chụp sau mouse-up. Sau refresh, kéo card vừa bị server đánh số lại để kiểm tra luồng tiếp theo dùng version mới.
- [ ] Chạy gate cuối: typecheck, lint, full tests, build, scoped Prettier và npm audit; ghi riêng baseline lỗi cũ, không tự sửa dependency.
- [ ] Review độc lập diff/tests/ảnh; sửa findings liên quan, chạy lại checks bị ảnh hưởng; một commit local sau review. Báo HEAD/worktree status và bằng chứng; không push/PR.

## Tự rà phạm vi

Chỉ sửa contract và đồng bộ thứ tự card cho happy path. Rollback đã có vẫn được kiểm tra hồi quy. Không thêm edge-case interview, đổi protocol hoặc refactor rộng.

## Kết quả thực hiện

Đã có RED trước sửa và GREEN sau sửa; full suite 112 file/1.005 test PASS, typecheck/build/scoped lint/Prettier PASS. Full lint/audit giữ findings baseline. Reviewer độc lập không có code findings trong happy path; lưu ý pointer geometry cần Playwright đã được người dùng miễn. Bằng chứng tại `docs/evidence/2026-12-11-card-move-order/README.md`. Không sửa Backend, không tự nhận issue #12 đã nghiệm thu. Cho phép push của người dùng có điều kiện hoàn thành toàn issue; điều kiện chưa đạt nên chỉ commit local.
