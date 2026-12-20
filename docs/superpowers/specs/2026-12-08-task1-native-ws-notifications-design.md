# Task 1 — Native WebSocket và thông báo

**Trạng thái: FINAL v1.0 — người dùng đã duyệt spec và plan ngày 2026-12-08 và cho phép thực hiện tuần tự, test có bằng chứng, review trước mỗi commit. Push/PR cần cho phép riêng.**

Ngày: 2026-12-08. Phụ trách Frontend: Người 2.

## 1. Mục đích và phạm vi

Làm Frontend nhận đúng giao thức `ws` của Backend, tiếp tục cho phép thao tác card qua REST khi realtime lỗi, và cập nhật thông báo mà không tạo thông báo nổi làm gián đoạn demo.

Luồng kiểm chứng: đăng nhập → chọn workspace → mở board → tạo/sửa/kéo thả card → xem thông báo. Chủ yếu demo Workspace Owner; vẫn kiểm tra Member và người không có quyền để tránh hồi quy phân quyền.

Người dùng đã đồng ý thứ tự: (1) realtime/trạng thái kết nối/thông báo; (2) bản nháp và card có thay đổi mới; (3) tích hợp idempotency khi Backend sẵn sàng. Tài liệu này chỉ lập kế hoạch cho (1).

## 2. Yêu cầu đã xác nhận

- Mất realtime nhưng API hoạt động: vẫn cho tạo, sửa và kéo thả card theo quyền hiện có.
- Hiện cảnh báo đang kết nối lại, cho biết thay đổi của người khác có thể chưa cập nhật.
- Khi kết nối trở lại: tự tải dữ liệu mới nhất.
- Thông báo mới chỉ cập nhật số trên chuông và danh sách; không thêm toast cho sự kiện mới.
- Khi mất realtime, kiểm tra thông báo bằng API mỗi **30.000 ms** khi tab đang được dùng.
- Không tự gửi lại thao tác ghi sau lỗi mạng/reconnect.
- Q1 đã được người dùng xác nhận: chuẩn bị và kiểm thử Frontend trước; chỉ nghiệm thu task 1 khi Người 1 bổ sung sự kiện thông báo và hai bên kiểm tra tích hợp cùng nhau. Xác nhận này không thay thế việc duyệt spec/plan final trước execute.
- Q2 đã được người dùng xác nhận: task 1 giữ nội dung title/description đang nhập trong bộ nhớ và cảnh báo khi card có thay đổi mới. Lưu và khôi phục bản nháp sau F5 vẫn thuộc task 2.
- Q3 đã được người dùng xác nhận: khi có xung đột, hiện hai bản cạnh nhau, tạm dừng tự lưu; người dùng tự chỉnh rồi chủ động bấm Lưu. Không tự gộp hoặc tự ghi đè.
- Q4 đã được người dùng xác nhận: trong task 1, danh sách board và thành viên workspace chỉ cần tải lại khi quay lại tab hoặc khi kết nối lại; không yêu cầu workspace live events.
- Q5 đã được người dùng xác nhận: mất mạng tạm thời vẫn giữ phiên; chỉ yêu cầu đăng nhập lại khi server xác nhận phiên không còn hợp lệ. Sửa hẹp xử lý refresh của HTTP client trong task 1 để thực hiện yêu cầu này.
- Q6 đã được người dùng xác nhận: thực hiện lần lượt từng phần trong chat này; chạy test có bằng chứng và nhờ reviewer độc lập review trước mỗi commit.

## 3. Những phần để task sau

- Task 2: lưu/khôi phục bản nháp tiêu đề và mô tả sau F5/mở lại trên cùng trình duyệt/máy, tách tài khoản, lựa chọn khôi phục/bỏ. Luồng đối chiếu và lưu chủ động khi xung đột đã thuộc task 1 theo Q3.
- Task 3: mã idempotency cho tạo card, giữ mã khi thử lại; Backend do Người 1 làm.
- Google chọn tài khoản và dropdown workspace/guard chuyển workspace thuộc Người 1, theo file bàn giao.
- Không xây tính năng làm việc offline có hàng đợi tự gửi, không thêm giao thức `JOIN_WORKSPACE` hoặc ghi card qua WebSocket.

## 4. Bằng chứng hiện trạng

| Vị trí | Hiện trạng | Ảnh hưởng |
| --- | --- | --- |
| `src/providers/RealtimeProvider.tsx` | Socket.IO, `/realtime/socket.io`, `board:join`, `workspace:join`, `card:move` | Không khớp Backend native ws |
| `../Backend/be/src/infrastructure/websocket/websocket.server.ts` (tính từ Nexora root: `Backend/be/...`) | `/realtime` hoặc `/api/v1/realtime`, token query, `JOIN_BOARD`/`LEAVE_BOARD`, close `4401 TOKEN_EXPIRED` | Phải dùng đúng frame và vòng đời xác thực |
| Backend `websocket.types.ts` | Có `CARD_CREATED/MOVED/UPDATED/ARCHIVED/DELETED`, `LIST_REORDERED`, `COMMENT_ADDED` | Chưa có sự kiện thông báo và proposal theo master plan |
| `src/components/navigation/NotificationCenter.tsx` | Có guard session/request, mutation barrier, xác minh đích và retry phân biệt | Phải giữ các sửa lỗi đã có trong staging |
| `src/hooks/useBoardDetail.ts` | `loadBoard` xóa board trên mọi lỗi; dùng cho cả tải ban đầu và refresh | Lỗi mạng lúc refresh có thể mất giao diện đang nhập |
| `CardDetailHeader.tsx`, `CardDetailDescription.tsx` | Đồng bộ draft theo props server | Refresh có thể đè bản đang nhập; cần giới hạn an toàn trước task 2 |
| `useWorkspaceBoards` và `useWorkspaceMembership` | Dùng `useWorkspaceRealtime` nhưng Backend chưa có workspace room/event | Không được giả vờ đã có workspace realtime |

Các nhận xét trên từ đọc code, chưa phải kết quả test/runtime sau triển khai.

## 5. Các cách thực hiện đã cân nhắc

1. **Đề xuất:** native ws chỉ nhận sự kiện, mọi thao tác ghi card dùng REST. Một kết nối cho mỗi phiên/tab; hook đăng ký board và đọc lại snapshot bằng REST. Khớp server đang có, không tạo hai đường ghi.
2. Thêm cầu nối Socket.IO vào Backend: tăng phạm vi Người 1 và trái bất biến đã chốt.
3. Dùng polling cho toàn bộ board/thông báo: đơn giản hơn nhưng không đạt yêu cầu native ws.

Lựa chọn (1) là đề xuất kỹ thuật của người viết, cần xác nhận trong vòng duyệt tài liệu.

## 6. Thiết kế đề xuất cho task 1

### 6.1. Kết nối và đăng ký board

- URL mặc định: origin hiện tại, đường dẫn `/realtime?token=<accessToken>`. `http` → `ws`, `https` → `wss`. Nếu có `VITE_SOCKET_URL`, coi là origin cấu hình; chuẩn hóa đường dẫn về `/realtime`. Không ghi token hoặc URL có token vào log/bằng chứng.
- Tạo socket trong effect, không trong render; không có socket khi chưa đăng nhập. Cleanup đóng socket, hủy timer/listener; callback của phiên/socket cũ không được cập nhật phiên mới.
- Client gửi `{ "action": "JOIN_BOARD", "boardId": "<uuid>" }`; rời board bằng `LEAVE_BOARD`. Chỉ báo board đã đăng ký sau `JOINED_BOARD` đúng board và đúng kết nối hiện tại.
- Nhiều hook cùng subscribe một board dùng đếm subscriber: một JOIN cho subscriber đầu, một LEAVE khi subscriber cuối rời. Reconnect join lại tất cả board còn được đăng ký.
- Board events dùng để invalidate snapshot đúng board, không áp trực tiếp payload thành dữ liệu card hoàn chỉnh. Gộp burst trong 80 ms, tối đa một refresh đang chạy và một lượt refresh tiếp nếu có sự kiện mới trong lúc chờ.
- Frame không phải JSON, sai envelope hoặc event lạ không crash ứng dụng. Board khác không được làm mới board đang xem.
- Timeout JOIN: **8.000 ms**; giữ trạng thái chưa đồng bộ, đọc lại quyền qua REST. Nếu REST xác nhận còn quyền, tạo lại connection theo backoff rồi JOIN lại; 403/404 thì dừng subscription tương ứng và xử lý mất quyền. Không gửi lại JOIN liên tục trên cùng kết nối vì phản hồi lỗi hiện không có boardId.

### 6.2. Mất kết nối và phiên đăng nhập

- Reconnect backoff: **1, 2, 4, 8, 16, 30 giây**, sau đó giữ trần 30 giây; thêm jitter 0–20% và chặn tổng delay ở 30 giây. Reset sau khi kết nối mở thành công. Không có timer reconnect sau logout/unmount.
- Trạng thái transport: `idle | connecting | connected | reconnecting | auth-required`; trạng thái board đăng ký riêng, không lấy socket OPEN làm bằng chứng đã JOIN.
- Browser không đọc được HTTP status của upgrade lỗi; không coi `onerror` chung là token hết hạn hoặc tự logout vì mất mạng.
- Với close 4401: xác minh phiên qua `/auth/me` dùng cơ chế refresh HTTP hiện có. Thành công thì reconnect kể cả access token không đổi (Backend hiện đóng socket theo thời gian kết nối); nếu token đổi, chỉ lifecycle của token mới được tạo socket. Dùng generation để không reconnect hai lần, áp backoff khi thất bại lặp lại. Nếu phiên bị xác nhận không hợp lệ thì kết thúc theo auth store.
- Finding đã xác nhận: `src/apis/client.ts` hiện catch mọi lỗi refresh rồi `clearAuth`, gồm lỗi mạng. **Q5 đã duyệt phạm vi sửa hẹp trong task 1:** lỗi refresh tạm thời (network, timeout, 429/5xx) giữ phiên và trả lỗi cho caller, không tự phát lại mutation; lỗi refresh xác nhận token không còn hợp lệ mới clearAuth. Ghi test phân biệt hai trường hợp; không suy ra phiên vô hiệu từ lỗi mạng hoặc lỗi ws chung.
- Giao diện dùng tiếng Anh như hiện tại: `Reconnecting live updates — changes from others may be delayed.`; khi đang tải bù dùng `Syncing latest changes…`. Copy là đề xuất kỹ thuật, chưa phải quyết định ngôn ngữ mới của người dùng.
- REST vẫn là đường tạo/sửa/kéo thả cả khi socket đang khỏe; ws không hỗ trợ card move command. Không thử ws rồi gửi REST lần hai.

### 6.3. Refresh an toàn và ranh giới task 2

- Tách `loadBoard()` tải màn hình/đổi board và `refreshBoard()` cập nhật nền. Refresh lỗi mạng/5xx giữ snapshot cũ và báo chưa cập nhật được; 403/404 xác nhận mất quyền/đã xóa thì xử lý theo quyền hiện hành, không giữ nội dung nhạy cảm trên màn hình như một bản còn truy cập được.
- Không remount drawer đang mở chỉ vì refresh; response board A/phiên cũ không được ghi vào board B/phiên mới.
- **Q2 đã xác nhận cho task 1:** bảo toàn bản nhập trong bộ nhớ ở title/description khi props thay đổi và cảnh báo có thay đổi mới; không tự lưu lại bản cũ sau reconnect. Nếu card server thay đổi lúc có bản nhập, tạm dừng autosave để tránh ghi đè. Khôi phục lâu dài sau F5 vẫn thuộc task 2.
- **Q3 đã xác nhận:** hiển thị bản đang nhập có thể chỉnh và bản server mới nhất chỉ đọc cạnh nhau. Người dùng tự đối chiếu/chỉnh title và description rồi bấm `Save` (Lưu); không tự gộp, không tự gửi. Trên màn hình hẹp, đề xuất xếp hai phần theo chiều dọc để đọc được đầy đủ.
- Save dùng OCC `updatedAt` của phiên bản server đang được đối chiếu, không dùng thời gian hiện tại hoặc lặng lẽ bỏ OCC. Nếu server lại thay đổi trước khi lưu và trả 409, giữ bản đang nhập, tải bản mới cho đối chiếu tiếp và vẫn dừng autosave; không tự đổi timestamp rồi gửi lại. Response lưu của card/phiên cũ không được xóa bản nhập mới hơn. Đây là chi tiết kỹ thuật để thực hiện yêu cầu không tự ghi đè.
- Nếu snapshot cũ về sau một mutation REST vừa thành công, không được lùi dữ liệu card về phiên bản trước; bỏ snapshot lỗi thời và yêu cầu một refresh mới. Giữ kiểm tra OCC bằng `updatedAt` hiện có.

### 6.4. Thông báo và polling dự phòng

- Dùng `notificationsApi` làm nguồn dữ liệu, event chỉ kích hoạt invalidation. Không cộng số chuông thủ công theo số event vì event có thể trùng.
- Khi kết nối mở: refresh unread count; list chỉ tải khi panel mở, đóng thì đánh dấu cần tải cho lần mở tới. Khi panel đang mở, event mới làm mới cả list và count.
- Poll dự phòng mỗi 30.000 ms nếu đã đăng nhập, tab `document.visibilityState === 'visible'` và transport chưa connected; không chạy nhiều request cùng loại chồng nhau. Tab ẩn dừng timer. Khi hiện lại lúc mất realtime, kiểm tra ngay một lần rồi tính tiếp 30 giây.
- Khi transport trở lại connected: dừng poll và refresh ngay một lần. Không toast thông báo mới. Lỗi poll giữ dữ liệu cũ và trạng thái lỗi có thể thử lại; không đánh số 0 giả.
- Giữ mọi guard session/epoch/request và mutation barrier của NotificationCenter; response trước read/delete hoặc trước đổi tài khoản không được hồi sinh dữ liệu cũ.
- Giữ điều hướng/xác minh đích hiện có `/boards/:boardId?cardId=:cardId`; mất quyền/đã xóa hiển thị phản hồi hiện có, không chuyển vào nội dung không xác minh được.

### 6.5. Backend còn thiếu và workspace

- `NOTIFICATION_CREATED` và `AI_PROPOSAL_UPDATED` là sự kiện **kế hoạch**, chưa phải contract đang hoạt động. Đề xuất Người 1 cung cấp JSON có trường `event` với đúng tên; sự kiện chỉ là tín hiệu invalidate theo user đã xác thực, nội dung đầy đủ lấy REST. Envelope bổ sung phải được Người 1 xác nhận bằng tài liệu/fixture trước nghiệm thu tích hợp. `AI_PROPOSAL_UPDATED` ở task 1 chỉ được nhận diện, không làm UI HITL.
- Nếu Backend chưa phát `NOTIFICATION_CREATED`, kết nối khỏe sẽ khiến poll dự phòng dừng và chuông không tự nhận tin mới. **Đã được người dùng xác nhận ở Q1: Frontend được chuẩn bị và kiểm thử trước, nhưng task 1 chưa được nghiệm thu đến khi Người 1 bổ sung sự kiện và hai bên kiểm tra tích hợp cùng nhau**. Test mô phỏng chỉ là kiểm tra Frontend; trạng thái trước khi tích hợp là `integration pending`.
- Backend chưa có JOIN_WORKSPACE hoặc workspace change event. **Q4 đã xác nhận:** giữ hook `useWorkspaceRealtime` ở mức tải lại danh sách board và thành viên workspace khi quay lại tab hoặc khi kết nối lại; không gửi action không hỗ trợ. Không yêu cầu Người 1 bổ sung workspace live events để nghiệm thu task 1. Nếu cần live workspace sau này, chốt contract và task riêng.
- Quy tắc kỹ thuật cho resync workspace: khi tab từ hidden chuyển visible, hoặc khi cửa sổ nhận focus trong lúc visible, gộp các trigger cùng lượt thành một refresh mỗi consumer/workspace; không polling workspace định kỳ. Một refresh đang chạy chỉ nhận thêm tối đa một yêu cầu refresh bù. Rời workspace/logout/unmount vô hiệu callback và response cũ, không làm mới dữ liệu tài khoản/workspace mới bằng kết quả cũ.

## 7. Phân chia file dự kiến

- Tạo `src/types/realtime.ts`: contract, trạng thái, event union.
- Tạo `src/providers/realtime-client.ts`: native connection, backoff, subscriptions, guards.
- Sửa `src/providers/RealtimeProvider.tsx`: React lifecycle, hook đăng ký board/workspace.
- Sửa NotificationCenter và tests: native invalidation, poll visible-only, giữ logic activation cũ.
- Sửa `src/hooks/useBoardDetail.ts`, `src/hooks/board/useBoardCardMutations.ts`: refresh nền và chuyển toàn bộ card move qua REST.
- Guard trong bộ nhớ đã được duyệt phạm vi Q2: sửa CardDetailHeader/Description và tests tương ứng; không tạo local persistence ở task 1.
- Q3: tạo `src/hooks/board/useCardEditConflict.ts` quản lý bản nhập/xung đột theo card trong drawer và `src/components/kanban/detail/CardConflictPanel.tsx` cho hai bản; tích hợp qua CardDetailDrawer, Header, Description hiện có, không thêm global draft store ở task 1.
- Thêm component riêng `src/components/kanban/BoardRealtimeStatus.tsx` trong BoardDetailPage để hiển thị cảnh báo; chỉ chỉnh điểm tích hợp, phối hợp Người 1 vì page/header thuộc phần file giao nhau.
- Sửa `package.json`, `package-lock.json`, `.env.example`: bỏ socket.io-client, sửa mô tả proxy `/realtime`. Giữ Vite proxy có sẵn.
- Q5 xác nhận sửa hẹp `src/apis/client.ts` và `src/apis/__tests__/client.test.ts` để lỗi refresh tạm thời không đăng xuất người dùng; không đổi kiến trúc auth hoặc thêm API refresh thứ hai.

## 8. Tiêu chí nghiệm thu và bằng chứng

1. Native JOIN đúng frame, ACK đúng board; không còn Socket.IO trong source hoặc dependency trực tiếp.
2. Hai phiên được phép cùng board: tạo/sửa/kéo thả ở A, B cập nhật; event sai board không tác động.
3. Ngắt ws nhưng giữ API: cảnh báo xuất hiện; create/update/move REST tiếp tục đúng một request cho mỗi thao tác chủ động; nối lại tự refresh.
4. Ngắt cả API: không tự gửi lại mutation; lỗi refresh không làm mất snapshot/editor đang nhập theo phạm vi guard trong bộ nhớ đã xác nhận ở Q2.
5. Thông báo: ws mới cập nhật chuông/list; disconnect + visible mới poll 30 giây; hidden dừng; reconnect dừng poll và refresh.
6. Logout/login/đổi token/board, nhiều subscriber, malformed frame, JOIN lỗi, REST chậm hoặc thất bại đều có test hồi quy.
7. Giữ nguyên các test read/delete/retry/verify target của thông báo; không làm mất ba commit sửa notification trên staging.
8. Full gate: `npm run typecheck`, `npm run lint`, `npm test -- --run --pool=forks`, `npm run build`; kiểm tra formatting các file thay đổi theo quy tắc repo; `npm audit` trước commit và ghi rõ phát hiện nếu có.
9. Bằng chứng lưu trong checkout thực thi tại `docs/evidence/2026-12-08-task1-native-ws/`: commit/branch, commands, exit codes, logs và bước tái hiện UI. Không lưu token/mật khẩu. Chưa chạy các gate này trong bước viết tài liệu.
10. Xung đột title/description: cả hai bản hiển thị, bản nhập không mất, không PATCH tự động do blur/debounce/reconnect. Save chủ động một request với OCC; 409 tiếp tục giữ bản nhập và cập nhật bản đối chiếu, không tự retry ghi. Có test response chậm và đổi card/phiên.
11. Q4: danh sách board và thành viên workspace tự refresh khi tab hiện lại/focus hoặc reconnect; không gửi JOIN_WORKSPACE, không tạo timer polling workspace, không để trigger trùng hoặc response cũ cập nhật sai scope.
12. Q5: lỗi network/timeout/429/5xx của bước refresh không clearAuth hoặc chuyển tới login; server xác nhận refresh token/phiên vô hiệu thì mới yêu cầu đăng nhập lại. Có test các request đang chờ refresh được kết thúc đúng và không tự replay mutation sau lỗi tạm thời.

## 9. Trạng thái duyệt

- Q1 đã giải quyết: kiểm thử Frontend trước, nghiệm thu chờ Backend và kiểm tra tích hợp hai bên. Không thêm polling khi kết nối khỏe chỉ để che phần Backend còn thiếu.
- Q2 đã giải quyết: guard bản nhập trong bộ nhớ và cảnh báo card có thay đổi mới thuộc task 1; persistence sau F5 thuộc task 2.
- Q3 đã giải quyết: xem hai bản cạnh nhau, tạm dừng tự lưu, người dùng tự chỉnh và bấm Lưu; không tự gộp/ghi đè.
- Q4 đã giải quyết: workspace board list/members refresh khi quay lại tab hoặc reconnect; workspace live events chưa có ở Backend và không phải điều kiện nghiệm thu task 1.
- Q5 đã giải quyết: lỗi mạng tạm thời không làm mất phiên; chỉ yêu cầu đăng nhập lại khi server xác nhận phiên không còn hợp lệ.
- Q6 đã giải quyết: làm tuần tự trong chat này, test có bằng chứng và review độc lập trước mỗi commit.

**Đã duyệt ngày 2026-12-08:** người dùng cho phép thực hiện Task 1 tuần tự theo toàn bộ spec và plan, bao gồm phương án native WebSocket nhận sự kiện và REST ghi card. Test có bằng chứng, review trước mỗi commit. Push và tạo PR cần cho phép riêng. Tiến độ triển khai và kiểm thử ghi tại `docs/evidence/2026-12-08-task1-native-ws/`.
