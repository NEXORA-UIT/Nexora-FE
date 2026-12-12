# Task riêng — Thứ tự kéo card và contract position

**Trạng thái:** Đã sửa theo spec/plan được duyệt; code review và automated checks hoàn tất. Ngày 2026-12-12 người dùng miễn Playwright bổ sung, chưa có ảnh acceptance mới; chốt local commit, issue #12 còn chờ tích hợp.
**Quyết định người dùng:** Tách khỏi task rollback. Không tự sửa Frontend/Backend cho lỗi này.

Đề xuất sửa Frontend theo contract index hiện có: [spec](../specs/2026-12-11-card-move-order-design.md), [plan](../plans/2026-12-11-card-move-order.md). Chưa triển khai.

## Bằng chứng 2026-12-11

Branch `feat/ws1-fe-native-ws`, Workspace Owner, workspace Test Websocket, board Thử 1. Chỉ di chuyển card QA CARD-005.

1. TO DO có CARD-003 rồi CARD-004; CARD-005 ở DONE.
2. Playwright kéo CARD-005 vào giữa CARD-003 và CARD-004.
3. PATCH `/cards/6e6d0c80-b807-4560-8f32-61ae1b51b211/move` gửi targetListId `bdd0dc6b-3bfd-432c-97a8-527afea7ff5a`, position `1536`.
4. Server trả 200, position `3072`. Reload: CARD-003, CARD-004, CARD-005. Card ở cuối thay vì giữa.

Ảnh/log trong [thư mục bằng chứng](<D:/Document/TÀI LIỆU ĐỒ ÁN 1/Nexora/artifacts/task1-ui-2026-12-11>): `order-01-before.png`, `order-02-after-response.png`, `order-03-after-reload.png`, `order-contract-results.json`. Không có pageerror. CARD-005 hiện ở cuối TO DO.

## Đối chiếu code và việc cần bàn riêng

Frontend `src/hooks/useKanbanDnd.ts` gửi midpoint từ `calculateMidpointPosition`. Backend `Backend/be/src/modules/cards/services/card.service.ts:moveCard` hiểu position là insertion index rồi rewrite các position. Người 1 và Người 2 cần thống nhất contract trước khi đổi; chưa quyết định bên nào sửa. Cần spec/plan riêng cho đầu/giữa/cuối và reorder cùng cột, OCC, kết quả sau reload. Không tự sửa Backend của Người 1.

Task rollback không đổi payload/thuật toán thứ tự thành công. Rollback dùng thứ tự đã xác nhận gần nhất; đối chiếu sau response mất không so trực tiếp numeric position gửi đi với GET do semantics hiện đang lệch.
