# Card move order — Spec

**Trạng thái:** FINAL v1.0 — người dùng đã duyệt và cho triển khai; ngày 2026-12-12 miễn bước kiểm thử Playwright bổ sung. Không có bằng chứng browser mới cho bản sửa này.
**Phạm vi:** Frontend, luồng kéo card thông thường; tiếp nối commit rollback `c4ff8f6`.

## Vấn đề và phương án đề xuất

Đã tái hiện bằng Playwright: kéo CARD-005 vào giữa CARD-003 và CARD-004, Frontend gửi position 1536; Backend trả 200/position 3072 và card xuống cuối sau reload. [Task và bằng chứng](../tasks/2026-12-11-card-move-order-contract.md).

Frontend hiện tính midpoint; Backend hiểu request position là chỉ số chèn bắt đầu từ 0, loại card đang kéo khỏi danh sách đích trước khi chèn. Backend sau đó chuẩn hóa số position lưu trữ và updatedAt của các card bị đổi thứ tự.

Đề xuất: sửa Frontend dùng contract Backend hiện có. Không đổi API Backend hoặc thêm tính năng mới. Đổi Backend sang midpoint sẽ mở rộng phạm vi và ảnh hưởng phần của Người 1, nên không chọn cho bản sửa nhỏ này.

## Hành vi cần đạt

1. Kéo vào đầu/giữa/cuối cột: sau khi thả và lưu thành công, card giữ đúng vị trí người dùng vừa chọn. Tải lại trang vẫn cùng thứ tự.
2. Áp dụng cả chuyển sang cột khác, cột trống và đổi thứ tự lên/xuống trong cùng cột.
3. Request `MoveCardInput.position` và `MoveCardRequest.position` là insertion index nguyên từ 0; tính trên cột đích đã loại card đang kéo. Ví dụ [A, B] chèn C ở giữa gửi 1; cột trống gửi 0; chèn cuối gửi số card hiện có ở đích sau khi loại card đang kéo.
4. `KanbanCard.position` trong dữ liệu server vẫn là số thứ tự lưu trữ, có thể là 1024/2048/3072; không biến response position thành insertion index, không dùng nó thay index request.
5. Khi nhận move thành công, danh sách local chèn theo index đã yêu cầu; không sort dựa trên position cũ của các card xung quanh vì server có thể vừa đánh số lại. Sau đó dùng luồng refresh hiện có lấy snapshot đầy đủ để đồng bộ position và updatedAt mới. Giữ board đang hiển thị trong lúc refresh.
6. Đổi Status trong panel dùng chung writer: giữ hành vi chuyển xuống cuối cột đích, gửi index cuối thay cho max position + 1024. Đây là tương thích caller hiện có, không mở rộng tính năng.
7. Giữ bản sửa rollback: nhãn đang lưu/lỗi, khóa kéo theo card, local rollback offline, Check again GET-only và không tự replay move. Giữ OCC, dữ liệu thành viên/nhãn card và business rule có sẵn.

## Phạm vi kiểm thử và nghiệm thu

- Board demo không bật search/filter, tối thiểu 3 card QA để nhìn rõ thứ tự.
- Unit/API contract test cho đầu/giữa/cuối, cột trống và reorder cùng cột; test local không nhảy vị trí do số position bị chuẩn hóa.
- Playwright kéo vào giữa, đầu và cuối; kéo lên/xuống trong cùng cột; so thứ tự sau response và sau reload. Chụp sau mouse-up.
- Regression rollback hiện có vẫn PASS. Không mở thêm ma trận mất mạng/concurrent edits; không sửa hai lỗi editor đã ghi trước đó.
- Không sửa Backend, không thêm dependency, không thay chức năng reorder list/checklist hoặc xóa util midpoint còn được dùng nơi khác.

## Quy trình

Sau khi được duyệt: test RED trước, sửa một phần nhỏ, test GREEN, Playwright có ảnh và log payload/response không chứa token, review độc lập trước commit local. Không push/PR khi chưa được cho phép.
