# Card move failure rollback — Spec

**Trạng thái:** FINAL v1.0 — người dùng đã duyệt bản rút gọn và cho phép triển khai ngày 2026-12-11. Giữ Q1–Q7; không mở rộng edge case.
**Ngày:** 2026-12-11.

## Mục tiêu

Hoàn thiện luồng kéo card: lưu thành công thì giữ vị trí đã lưu; lưu thất bại thì trả về vị trí xác nhận gần nhất ngay cả khi offline, báo lỗi và để người dùng tự kéo lại.

## Phạm vi đã chốt

1. Card đang chờ lưu có nhãn `Saving move…` và tạm khóa kéo chính card đó. Các card khác vẫn dùng bình thường.
2. Move thất bại: bỏ preview của lần kéo thất bại, trả card về cột/thứ tự đã xác nhận bằng dữ liệu local; không chờ GET thành công.
3. Báo lỗi một lần và giữ nhãn `Move not saved` trên card đến khi người dùng kéo lại hoặc đóng nhãn. Đóng nhãn không gửi request hoặc mở card.
4. Có mạng lại thì tự GET đối chiếu qua cơ chế refresh hiện có. Không tự gửi lại move. Nếu xác nhận vị trí mong muốn đã lưu thì dùng dữ liệu server và hiện `Move confirmed saved`; nếu vị trí đã thay đổi thì dùng vị trí mới và báo `Card position changed. Check it before dragging again.`
5. GET đối chiếu thất bại: giữ nhãn và nút `Check again`. Nút chỉ GET, chặn bấm lặp khi đang kiểm tra, không gọi move.
6. Giữ auth/session guards, OCC, mutation barrier và business rule hiện có. Không restore nguyên một snapshot board cũ lên thay đổi mới hoặc card khác đang thao tác.
7. UI theo tiếng Anh hiện có. Nhãn dùng copy đã chốt; đề xuất Q8 đổi tên nhãn chưa được duyệt nên không đưa vào bản này.

## Bằng chứng và nguyên nhân cần regression xác nhận

Playwright tái hiện hai lần: CARD-005 từ DONE kéo vào TO DO khi offline; PATCH /move lỗi, nhưng card vẫn hiện ở TO DO sau 2 giây. Online và reload mới về DONE.

`useKanbanDnd` giữ preview riêng; mutation bắt lỗi rồi gọi reloadBoard để phục hồi. GET cũng thất bại khi offline nên preview không được reset. Bản sửa cần kết quả move rõ ràng để DnD rollback local.

Bằng chứng: [network-report.md](<D:/Document/TÀI LIỆU ĐỒ ÁN 1/Nexora/artifacts/task1-ui-2026-12-11/network-report.md>), ảnh net-08 và log network-rollback-results.json cùng thư mục.

## Giới hạn và task riêng

- Lỗi thứ tự khi kéo vào giữa đã được Playwright xác nhận và tách tại [task riêng](../tasks/2026-12-11-card-move-order-contract.md). Không đổi contract position hoặc thuật toán lưu thứ tự thành công trong task rollback.
- Backend chuẩn hóa position khác số midpoint Frontend gửi. Khi GET đối chiếu, xem cột và thứ tự thực tế đã lưu; không so numeric position request với GET để khẳng định thành công. `Move confirmed saved` chỉ xác nhận trạng thái vị trí mong muốn hiện tồn tại trên server, không truy nguyên người/thao tác gây ra nó. Không đủ bằng chứng thì chỉ dùng dữ liệu server và không báo thành công.
- Panel tự đóng khi mất realtime, cảnh báo xung đột sai khi offline, lưu nháp qua F5 và backend idempotency để task khác.
- Dừng mở rộng các kịch bản cạnh tranh phức tạp, tổ hợp response đến muộn và thay đổi copy Q8 trong đợt này. Giữ các bảo vệ hiện có, không xây cơ chế tổng quát mới.

## Kiểm tra đủ để nghiệm thu bản sửa nhỏ

- Online: kéo card, thấy đang lưu, lưu xong và reload giữ vị trí server.
- Offline trước khi thả: card trở lại cột/thứ tự cũ khi vẫn offline; nhãn lỗi còn, card khác dùng được.
- Có mạng lại không tự PATCH; GET hoặc Check again kiểm tra dữ liệu, kéo lại thủ công lưu thành công.
- Test có bằng chứng RED/GREEN; Playwright chụp sau mouse-up. Review độc lập trước commit local; push/PR chỉ khi có phép.

## Ghi nhận refine

Q1 khóa từng card; Q2 nhãn lỗi; Q3 tự kiểm tra sau online; Q4 ưu tiên vị trí server mới; Q5 nhãn đang lưu; Q6 tách lỗi thứ tự; Q7 nút kiểm tra lại: đã đồng ý.

Người dùng yêu cầu dừng đi sâu edge case, ưu tiên phát triển và hoàn thiện happy path. Không còn câu hỏi chức năng mới trong bản này.
