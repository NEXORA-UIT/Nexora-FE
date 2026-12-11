# Card Move Failure Rollback Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans, thực hiện nối tiếp một phần nhỏ; review độc lập trước commit.

**Trạng thái:** FINAL v1.0 — người dùng đã duyệt bản rút gọn và cho phép thực hiện ngày 2026-12-11. Đã triển khai/test/review, đang chuẩn bị commit local.
**Goal:** Move lỗi được rollback local ngay cả khi offline, kèm trạng thái rõ ràng và kéo lại thủ công.
**Architecture:** REST writer giữ nguyên; trả kết quả thành công/thất bại/hủy rõ ràng cho DnD. Pending và lỗi theo card; preview local phục hồi mà không dựa vào GET. GET refresh hiện có dùng để đối chiếu sau online hoặc Check again.
**Tech Stack:** React, TypeScript, dnd-kit, Vitest/Testing Library, Playwright.
**Spec:** [Spec rút gọn](../specs/2026-12-11-card-move-failure-rollback-design.md).

## Ràng buộc

- Giữ Q1–Q7 đã chốt; không thêm câu hỏi UI hoặc edge case mới.
- Không replay mutation; không khóa cả board; giữ guards/OCC/business rule có sẵn.
- Không đổi position contract; lỗi thứ tự thuộc [task riêng](../tasks/2026-12-11-card-move-order-contract.md).
- Không thêm dependency hoặc sửa backend. Chỉ sửa phạm vi cần thiết của rollback.
- Review trước commit, chưa push/PR khi chưa được phép.

## File map và contract

- `src/types/kanban.ts`: thêm `CardMoveResult` với các nhánh `{ status: 'saved'; card: KanbanCard }`, `{ status: 'failed' }`, `{ status: 'cancelled' }`.
- `src/hooks/board/useBoardCardMutations.ts`: `handleCommitMoveCard(cardId: string, payload: MoveCardInput): Promise<CardMoveResult>`. Giữ toast/REST writer và cập nhật board như hiện có; failure trả outcome thay vì chỉ trông chờ reload. Caller đổi Status trả boolean theo outcome saved, không nuốt lỗi thành thành công.
- `src/hooks/useKanbanDnd.ts`: nhận callback Promise<CardMoveResult>; pending/error theo card, local rollback và trạng thái đối chiếu. Request kết thúc phải gỡ đúng khóa; không reset preview card khác đang kéo. Không rewrite board snapshot cũ.
- `src/components/kanban/KanbanBoard.tsx`: nối pending state vào SortableCardItem; `useSortable` disabled chỉ với card đó; nối nhãn/lệnh đóng và kiểm tra lại.
- `src/components/kanban/KanbanCard.tsx`: props tùy chọn `isMovePending?: boolean`, `moveError?: string`, `isCheckingMove?: boolean`, `onDismissMoveError?: () => void`, `onCheckMove?: () => void`; nút con không kích hoạt click mở card/drag.
- `src/hooks/useBoardDetail.ts`, `src/pages/boards/BoardDetailPage.tsx`: nối online/Check again với refresh hiện có và boardRefreshVersion để chỉ đối chiếu snapshot GET mới áp dụng thành công. Không coi promise refresh resolve là GET đã thành công vì hàm hiện tại bắt lỗi nội bộ.
- Tests: `src/hooks/__tests__/useKanbanDnd.test.tsx`, `src/hooks/board/__tests__/useBoardHooks.test.ts`, `src/hooks/__tests__/useBoardDetail.test.ts`; tạo `src/components/kanban/__tests__/KanbanCard.moveFailure.test.tsx` cho nhãn/nút.
- Evidence: `docs/evidence/2026-12-11-card-move-rollback/`.

## Một phần triển khai và review

- [x] Viết regression move reject + reload reject: preview trở lại cột/thứ tự đã xác nhận khi offline. Lưu RED từ focused tests, xác nhận fail đúng hành vi.
- [x] Sửa outcome và local rollback. Rà caller Status và props callback để dùng cùng contract, không có unhandled rejection.
- [x] Thêm pending từng card và `Saving move…`; hoàn tất success bỏ nhãn, failure thành `Move not saved`; giữ nhãn đến kéo lại/đóng.
- [x] Nối GET kiểm tra sau online và Check again. Dùng cột, thứ tự giữa card và version của snapshot mới để đối chiếu trạng thái mong muốn; không so midpoint request với position server. Nếu GET không đủ bằng chứng, không báo đã lưu. Không thay mutation payload để sửa lỗi thứ tự.
- [x] Test tập trung: online success; offline rollback; khóa A nhưng B vẫn kéo được; nhãn/đóng nhãn; Check again chỉ GET và chống click lặp; không tự gọi lại move sau online. Các guards cũ được giữ, không mở ma trận edge case mới.
- [x] Chạy `npm test -- --run --pool=forks src/hooks/__tests__/useKanbanDnd.test.tsx src/hooks/board/__tests__/useBoardHooks.test.ts src/hooks/__tests__/useBoardDetail.test.ts src/components/kanban/__tests__/KanbanCard.moveFailure.test.tsx`; kỳ vọng PASS.
- [x] Playwright trên card QA: online kéo/lưu; ngắt mạng sau mouse-down, drop và chụp rollback khi vẫn offline; nối lại/Check again không PATCH; tự kéo lại lưu 200 và reload đúng vị trí server. Không chụp full-page giữa mouse-down và mouse-up.
- [x] Chạy typecheck, lint, full tests, build; Prettier file thay đổi và npm audit trước commit. Lưu lệnh/exit code, phân biệt baseline lỗi cũ; không tự sửa dependency ngoài phạm vi.
- [x] Request review độc lập; sửa finding liên quan và chạy lại checks bị ảnh hưởng. Một commit local cho code/tests/evidence sau review; báo HEAD và trạng thái worktree, không push/PR.

## Để sau

Không triển khai lỗi thứ tự, hai lỗi editor đã ghi nhận, nhãn Q8, cơ chế khôi phục tổng quát hoặc toàn bộ tổ hợp concurrent/late-response trong đợt này. Nếu gặp lỗi thực cản luồng chính thì ghi bằng chứng trước khi mở rộng phạm vi.

## Tự rà

Mỗi yêu cầu Q1–Q7 có bước triển khai và kiểm tra luồng chính. Không cần skill/agent mới để tiếp tục refine. Kết quả execution, review và ảnh Playwright ở docs/evidence/2026-12-11-card-move-rollback/. Lint/audit còn finding baseline; các kiểm tra runtime/type/build đã PASS.
