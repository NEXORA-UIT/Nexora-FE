# Task 1 — Native WebSocket và thông báo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Trạng thái:** FINAL v1.0 — người dùng đã duyệt ngày 2026-12-08 và cho phép thực hiện tuần tự, test có bằng chứng, review trước mỗi commit. Push/PR cần cho phép riêng. Lưu/khôi phục bản nháp sau F5 và idempotency thuộc task sau.

**Goal:** Thay Socket.IO bằng native ws đúng Backend, giữ card mutations qua REST và thông báo với poll dự phòng 30 giây.

**Architecture:** Một native connection mỗi phiên/tab qua Provider; board events invalidate REST snapshot. NotificationCenter giữ logic session/mutation hiện có; transport chỉ kích hoạt refresh. Snapshot nền và UI không bị phá khi kết nối tạm lỗi.

**Tech Stack:** React 18, TypeScript, browser WebSocket, REST client hiện có, Vitest/Testing Library; Backend Express + ws chỉ đọc contract trong task Frontend.

**Spec:** [2026-12-08-task1-native-ws-notifications-design.md](../specs/2026-12-08-task1-native-ws-notifications-design.md).

## Global Constraints

- Mặc định `/realtime?token=<accessToken>`, `ws/wss` theo origin; không log token.
- Board subscribe dùng `JOIN_BOARD`/`LEAVE_BOARD`, trạng thái join sau `JOINED_BOARD` đúng board/kết nối.
- REST là đường ghi create/update/move; không tự phát lại mutation sau reconnect.
- Poll thông báo **30.000 ms**, chỉ khi tab visible và realtime chưa connected; không toast tin mới.
- JOIN timeout **8.000 ms**; burst refresh **80 ms**.
- Reconnect **1, 2, 4, 8, 16, 30 giây**, jitter 0–20%, tổng delay tối đa 30 giây.
- Ngôn ngữ UI theo tiếng Anh hiện có. Không thêm dependency runtime cho transport.
- Q1 đã xác nhận: Frontend được chuẩn bị và kiểm thử trước; chỉ nghiệm thu task 1 khi Backend bổ sung sự kiện thông báo và hai bên kiểm tra tích hợp cùng nhau. Mock PASS chưa phải nghiệm thu; chưa duyệt execute trước spec/plan final.
- Q2–Q3 đã xác nhận: giữ title/description đang nhập trong bộ nhớ, cảnh báo và hiện hai bản cạnh nhau khi xung đột; dừng autosave, người dùng chỉnh rồi bấm Save, không tự gộp hoặc ghi đè. Lưu/khôi phục sau F5 vẫn ở task 2.
- Q4 đã xác nhận: danh sách board và thành viên workspace chỉ resync khi quay lại tab hoặc reconnect; không yêu cầu bổ sung workspace live events cho task 1. Không gửi JOIN_WORKSPACE hoặc thêm polling workspace định kỳ.
- Q5 đã xác nhận: giữ phiên khi refresh gặp lỗi mạng tạm thời, chỉ yêu cầu đăng nhập lại khi server xác nhận phiên không còn hợp lệ. Phạm vi sửa hẹp HTTP client và tests thuộc task 1.
- Q6 đã xác nhận: làm lần lượt từng phần trong chat này; chạy test có bằng chứng và nhờ reviewer độc lập review trước mỗi commit. Dùng `superpowers:executing-plans` để thực hiện plan sau khi được duyệt, rồi dùng `requesting-code-review` độc lập trước từng commit.
- Mỗi phần phải test và request review trước commit. Chỉ push/mở PR vào staging sau khi người dùng cho phép.

## Review Focus

1. Token refresh/logout khi request cũ đang chờ: phiên cũ không cập nhật dữ liệu phiên mới — phần A/C.
2. Hai hook subscribe cùng board và StrictMode: không JOIN/LEAVE nhầm hoặc nhân socket/timer — phần A.
3. Snapshot chậm về sau mutation thành công: không lùi card về bản trước — phần B.
4. Poll đang chạy khi mark-read/delete/reconnect: không hồi sinh thông báo cũ hoặc tăng số request không giới hạn — phần C.
5. Backend khỏe nhưng chưa phát notification event: test mock không được dùng làm bằng chứng end-to-end — phần D.

## Chuẩn bị trước thực thi (chỉ sau khi duyệt final)

- [ ] Đọc spec final và dùng `using-git-worktrees`; kiểm tra lại mọi worktree Frontend và hai thư mục QA/artifacts chưa tracked. Không xóa hoặc bỏ thay đổi cũ.
- [ ] Tạo branch dự kiến `feat/ws1-fe-native-ws` từ staging local đã xác minh, worktree dưới `C:/Users/ADMIN/.codex/worktrees/<name>/Frontend`; dùng công cụ attachment của Codex gắn checkout vào chat. Nếu tên đã tồn tại, kiểm tra nội dung rồi chọn tên không xung đột.
- [ ] Ghi baseline `git status`, commit HEAD, worktrees; chạy full quality gate để phân biệt lỗi có sẵn. Không reset staging hoặc push các commit local đang ahead.
- [ ] Đọc lại `agent-docs/AGENTS.md` và tài liệu architecture/testing/API; xác nhận Người 1 không đang sửa cùng điểm tích hợp BoardDetailPage.
- [ ] Ghi fixture `NOTIFICATION_CREATED` dự kiến để phát triển/test Frontend trước; giữ nhãn planned khi chưa được Người 1 xác nhận. Fixture Backend cuối cùng là điều kiện trước kiểm tra tích hợp, không chặn việc chuẩn bị và test mô phỏng Frontend sau khi plan final được duyệt.

## Bản đồ file và interface

### Phần A — Native transport và React subscriptions

**Files:** tạo `src/types/realtime.ts`, `src/providers/realtime-client.ts`, `src/providers/__tests__/realtime-client.test.ts`, `src/test/realtime-websocket.stub.ts`; sửa `src/providers/RealtimeProvider.tsx`, `src/providers/__tests__/RealtimeProvider.test.tsx`.

**Callsites cần chuyển trong cùng phần A để commit chạy được:** `src/hooks/useBoardDetail.ts` và `src/hooks/board/useBoardCardMutations.ts` bỏ `moveCardRealtime` và dùng REST move; `NotificationCenter.tsx` chuyển tối thiểu event subscription sang facade mới; các mock/expect liên quan trong tests useBoardHooks/NotificationCenter chuyển tương ứng. Phần B bổ sung refresh an toàn, phần C bổ sung polling, không đợi tới B/C mới sửa import/interface đã bị xóa ở A. Q5 đã duyệt sửa auth hẹp: `src/apis/client.ts` và `src/apis/__tests__/client.test.ts`.

**Interfaces đề xuất:**

```ts
type RealtimeStatus = "idle" | "connecting" | "connected" | "reconnecting" | "auth-required";
type RealtimeEvent = BoardRealtimeEvent | NotificationInvalidationEvent | ProposalInvalidationEvent;
interface RealtimeClient {
  getStatus(): RealtimeStatus;
  onStatus(listener: (status: RealtimeStatus) => void): () => void;
  onEvent(listener: (event: RealtimeEvent) => void): () => void;
  subscribeBoard(boardId: string, onJoined: (joined: boolean) => void): () => void;
  dispose(): void;
}
// BoardRealtimeEvent theo envelope Backend; hai invalidation event theo fixture được khóa.
function createRealtimeClient(options: {
  token: string;
  origin: string;
  onAuthExpired: () => Promise<void>;
}): RealtimeClient;
function useRealtime(): { client: RealtimeClient | null; status: RealtimeStatus };
function useBoardRealtime(boardId: string | undefined, reloadBoard: () => Promise<void>): {
  isConnected: boolean;
  isJoined: boolean;
};
function useWorkspaceRealtime(workspaceId: string | undefined, reloadWorkspace: () => Promise<void>): void;
```

- [ ] Viết stub browser WebSocket có `open/message/close/error`, sent frames và listener cleanup; không dùng Socket.IO mock cho tests mới.
- [ ] Viết tests URL `http→ws`, `https→wss`, encode token, không token không socket; JOIN đúng JSON, ACK board khác bị bỏ; hai subscriber chỉ JOIN một lần, LEAVE khi subscriber cuối rời.
- [ ] Viết tests fake timers: reconnect theo các delay/trần spec với mock random; logout/unmount/token change hủy timer/socket cũ; old socket messages không đổi session mới; malformed frame không throw; JOIN timeout/error không báo live và không lặp JOIN vô hạn. JOIN timeout + REST còn quyền phải tạo lại connection theo backoff; 403/404 dừng subscription.
- [ ] Run `npm test -- --run --pool=forks src/providers/__tests__/realtime-client.test.ts src/providers/__tests__/RealtimeProvider.test.tsx`; xác nhận test mới fail vì behavior chưa có.
- [ ] Implement types/client/provider theo interface; nhận callbacks auth, dùng ticket/generation hiện có; board burst queue single-flight. Browser native tự trả lời ping/pong control frame, không tự tạo JSON ping protocol.
- [ ] Implement Q4 trong `useWorkspaceRealtime`: lắng nghe reconnect, `visibilitychange` thành visible và `window.focus` khi visible; coalesce trigger cùng lượt, single-flight + tối đa một refresh bù mỗi consumer/workspace. Không gửi JOIN_WORKSPACE và không tạo polling workspace định kỳ. Giữ initial load/mutation refresh hiện có của consumers.
- [ ] Test Q4 trong `RealtimeProvider.test.tsx`: tab hiện lại/focus/reconnect gọi refresh đúng workspace; visibility+focus cùng lượt không nhân request; callback bị reject không gây unhandled rejection; cleanup hủy listener; response sau rời workspace/logout không cập nhật scope mới. Kiểm tra consumers `useWorkspaceBoards`, `useWorkspaceMembership` giữ request/session guards tương ứng.
- [ ] Xử lý close 4401 qua auth path hiện có: `/auth/me` 200 phải tạo lại socket kể cả token giữ nguyên; token đổi chỉ tạo một socket theo generation. Test close lặp không gây tight reconnect loop.
- [ ] Thực hiện Q5 sau khi toàn plan final được duyệt: sửa interceptor refresh để lỗi network/timeout/429/5xx giữ phiên, reject request đang chờ và không replay mutation; refresh xác nhận token vô hiệu mới clearAuth. Dùng single-flight refresh/queue hiện có, không tạo cơ chế auth song song. Viết failing tests trước cho cả hai nhánh, kiểm tra các pending request kết thúc thay vì treo; chạy `npm test -- --run --pool=forks src/apis/__tests__/client.test.ts` đến PASS.
- [ ] Chạy focused tests, typecheck; request review rồi mới commit nhóm A khi các consumer compile/test. Có thể stage migration callsites cơ học vào cùng commit để không có commit import facade không tồn tại.

### Phần B — REST mutations và refresh board an toàn

**Files:** sửa `src/hooks/useBoardDetail.ts`, `src/hooks/board/useBoardCardMutations.ts`, tests `src/hooks/__tests__/useBoardDetail.test.ts`, `src/hooks/board/__tests__/useBoardHooks.test.ts`; tạo `src/components/kanban/BoardRealtimeStatus.tsx` và test cùng thư mục `__tests__/BoardRealtimeStatus.test.tsx`; sửa điểm tích hợp `src/pages/boards/BoardDetailPage.tsx`.

**Guard/editor đã được duyệt phạm vi ở Q2–Q3:** sửa `CardDetailDrawer.tsx`, `CardDetailHeader.tsx`, `CardDetailDescription.tsx`, các types props tại `src/components/kanban/detail/types.ts` khi cần; tạo `src/hooks/board/useCardEditConflict.ts`, test `src/hooks/board/__tests__/useCardEditConflict.test.ts`, `src/components/kanban/detail/CardConflictPanel.tsx` và `src/components/kanban/detail/__tests__/CardConflictPanel.test.tsx`; giữ và bổ sung tests HeaderAndMetadata/Sections/Drawer hiện có.

**Interfaces:** consumes `useBoardRealtime`/`useRealtime` phần A. Trong `useBoardDetail`: `loadBoard(): Promise<void>` cho lần tải chính; `refreshBoard(): Promise<void>` cho cập nhật nền. Bỏ `moveCardRealtime` khỏi options mutation và callsites; hook xuất thêm `refreshError: string | null`. `BoardRealtimeStatus({status, isJoined, refreshError})` hiển thị copy của spec, không điều khiển quyền ghi.

**Interface editor đề xuất:** `useCardEditConflict(card: KanbanCard, onUpdate: (payload: UpdateCardInput) => Promise<void>)` sở hữu title/description draft, snapshot server đối chiếu, trạng thái conflict/saving/error trong CardDetailDrawer. Hook trả `{ draft, latestSnapshot, isConflict, isSaving, saveError, setTitle, setDescription, save }`; `draft` gồm `{ title: string; description: string }`, `latestSnapshot` gồm hai trường đó và `{ updatedAt: string }`; setters nhận string, `save(): Promise<void>`. `CardConflictPanel({ draft, latestSnapshot, isSaving, saveError, onTitleChange, onDescriptionChange, onSave })` chỉ render/edit, không gọi API trực tiếp. Header/Description nhận model dùng chung từ drawer; đồng bộ card/phiên mới reset model, không dùng store toàn cục. Khi không conflict giữ hành vi autosave hiện có trong scope, nhưng mọi đường blur/debounce phải dừng khi conflict hoặc request trước chưa rõ kết quả.

- [ ] Viết test create/update/move REST vẫn thành công khi realtime disconnect và khi connected; move đúng một request, không gửi mutation ws.
- [ ] Viết test refresh mạng/5xx giữ snapshot/selected card; initial load lỗi vẫn có error screen; 403/404 xóa snapshot phù hợp; stale A response không ghi sang B; response trước mutation không lùi snapshot sau mutation.
- [ ] Viết regression test đang nhập title/description gặp refresh vẫn giữ text và drawer, không tự PATCH bản cũ khi server version đã đổi; hiện cảnh báo có thay đổi mới. Không local persistence.
- [ ] Viết failing tests Q3: panel có bản nhập và server riêng; server pane chỉ đọc; blur/debounce/reconnect không gửi PATCH khi conflict; chỉnh rồi click Save chỉ gửi một request với `updatedAt` bản đối chiếu. 409 giữ draft và đưa bản server mới về panel; không tự retry. Save lỗi mạng giữ draft; response cũ không xóa chữ gõ thêm hoặc tác động card/phiên mới.
- [ ] Implement hook và panel theo interface: hủy timer autosave khi vào conflict, share model giữa title/description và panel; Save qua `onUpdate`/REST hiện có và giữ OCC. Không tự copy trường server vào draft hoặc tự merge. Khi đang saving khóa nút Save để không gửi đôi; tránh tự chuyển lại autosave sau response lỗi/409.
- [ ] Run focused tests để ghi nhận fail; triển khai REST-only moves, background refresh và guard. Dùng generation cho refresh/mutation để vô hiệu snapshot cũ, refresh bù sau mutation khi cần.
- [ ] Thêm `BoardRealtimeStatus` với `role="status"`, cảnh báo reconnect và refresh chưa thành công. Giữ badge Live hiện có nếu phù hợp; không nhân hai cảnh báo trùng, chỉ sửa điểm tích hợp cần thiết sau phối hợp Người 1.
- [ ] Run `npm test -- --run --pool=forks src/hooks/__tests__/useBoardDetail.test.ts src/hooks/board/__tests__/useBoardHooks.test.ts src/components/kanban/detail/__tests__/CardDetailHeaderAndMetadata.test.tsx src/components/kanban/detail/__tests__/CardDetailSections.test.tsx src/components/kanban/__tests__/BoardRealtimeStatus.test.tsx` và tests BoardDetailPage hiện có. Kỳ vọng PASS, không mất input/rollback thành công.
- [ ] Run `npm test -- --run --pool=forks src/hooks/board/__tests__/useCardEditConflict.test.ts src/components/kanban/detail/__tests__/CardConflictPanel.test.tsx src/components/kanban/detail/__tests__/CardDetailDrawer.test.tsx`; kỳ vọng PASS toàn bộ luồng Q3 và drawer cũ.
- [ ] Request review và xử lý findings trước commit nhóm B.

### Phần C — Thông báo, invalidation và polling

**Files:** sửa `src/components/navigation/NotificationCenter.tsx`, `src/components/navigation/__tests__/NotificationCenter.test.tsx`; giữ `src/utils/notification-target.ts` và tests hiện có trừ lỗi có bằng chứng.

**Interfaces:** consumes `{client,status}=useRealtime()` phần A; callback `client.onEvent` invalidate khi `event === 'NOTIFICATION_CREATED'`. Các hàm `invalidate`, `scheduleRefresh`, session ticket và mutation barrier trong component tiếp tục là nơi phối hợp đọc/ghi. Không tạo API client/store notification thứ hai.

- [ ] Chuyển mock Socket.IO sang facade phần A; giữ nguyên toàn bộ tests activation/read/delete/retry/session.
- [ ] Viết fake timer tests disconnect visible: `29_999` ms chưa poll, `30_000` ms một lượt; hidden không poll; visible lại refresh một lần và lập lịch lại; connected dừng poll và refresh; logout/unmount không còn timers/reads.
- [ ] Viết tests event duplicate/burst chỉ invalidate, không tự cộng badge; panel đóng chỉ refresh count, mở thì thêm list; một request đang chờ không khởi động thêm cùng loại; yêu cầu mới được coalesce sau khi request hoàn tất.
- [ ] Viết tests polling in-flight + read/delete, late response phiên cũ, refresh failures giữ số cũ thay vì thành 0; không toast vì tin mới. Run test để ghi nhận fail trước triển khai.
- [ ] Implement subscriptions/poll vào lifecycle component; chạy timer chỉ visible + authenticated + chưa connected, scheduler không tự gửi lại mutation. Khóa fixture event Backend trước test tích hợp.
- [ ] Run `npm test -- --run --pool=forks src/components/navigation/__tests__/NotificationCenter.test.tsx src/utils/__tests__/notification-target.test.ts`; kỳ vọng tests cũ/mới đều PASS.
- [ ] Request review rồi commit nhóm C.

### Phần D — Gỡ Socket.IO, quality gate và bằng chứng tích hợp

**Files:** `package.json`, `package-lock.json`, `.env.example`, `docs/evidence/2026-12-08-task1-native-ws/README.md`; logs/screenshot đã loại thông tin xác thực trong cùng thư mục. Đọc `vite.config.ts` để kiểm tra proxy; chỉ sửa nếu test thật chứng minh cần thiết.

**Interfaces:** sử dụng toàn bộ A–C và Backend Người 1 đã phát `NOTIFICATION_CREATED` đúng fixture.

- [ ] Sau khi không còn consumer cũ, chạy `npm uninstall socket.io-client`; kiểm tra diff package/lock không có thay đổi dependency ngoài dự kiến. Sửa `.env.example` từ `/realtime/socket.io` sang `/realtime`.
- [ ] Kiểm tra `rg -n 'socket.io-client|/realtime/socket.io|board:join|workspace:join|card:move' src .env.example package.json`; kỳ vọng không còn callsite/config cũ (ngoại trừ văn bản lịch sử nếu có, phải giải thích).
- [ ] Full gate riêng từng lệnh, lưu output và exit code: `npm run typecheck`; `npm run lint`; `npm test -- --run --pool=forks`; `npm run build`. Chạy Prettier check trên file thay đổi và `npm audit` trước commit; không tự sửa dependency diện rộng khi audit có finding.
- [ ] Demo thực với hai phiên riêng đã xác nhận quyền trên board test: tạo/sửa/kéo thả; ngắt chỉ ws rồi REST; nối lại; thông báo cho đúng người nhận; visible/hidden polling; bản nhập đang mở vẫn còn sau refresh nền/reconnect. Không kiểm tra lưu qua F5 ở task này vì thuộc task 2. Dùng dữ liệu kiểm tra có tên riêng; không xóa vĩnh viễn dữ liệu sẵn có.
- [ ] Theo Q1 đã xác nhận: nếu Backend chưa có notification event, ghi `integration pending` và giữ task chưa nghiệm thu dù kiểm thử Frontend đã PASS. Khi Người 1 cung cấp sự kiện/fixture, chạy kiểm tra tích hợp cùng nhau rồi mới cập nhật kết luận. Không push/mở PR để vượt điều kiện này.
- [ ] Ghi bằng chứng: branch/HEAD, commands/exit codes, thao tác và kết quả mong đợi/thực tế, screenshot cần thiết, giới hạn workspace realtime. Không có token/URL chứa token hoặc mật khẩu trong artifact.
- [ ] Dùng `requesting-code-review` để review toàn diff và các giới hạn theo spec; sửa findings, chạy lại checks bị tác động; chia commit cuối hợp lý sau review. Từng phần trước đó cũng đã review trước commit.
- [ ] Trình kết quả cho người dùng. Push và PR vào staging chỉ khi được người dùng cho phép rõ ràng.

## Tự rà soát plan

- Contract/lifecycle/reconnect: A; REST/snapshot/cảnh báo/guard: B; notifications/poll/regression activation: C; dependencies/full gates/bằng chứng: D.
- Các interface trong B/C dùng thống nhất facade A; `useWorkspaceRealtime` còn consumer thật nên phải được chuyển, không được xóa thẳng.
- Các quyết định Q1–Q6 đã được ghi nhận; phương án kỹ thuật native WebSocket + REST được trình trong bản final. Plan chỉ được thực thi sau khi người dùng duyệt toàn bộ spec và plan.
- Chưa chạy test, chưa có bằng chứng implementation. Plan có các phần A–D để thực hiện tuần tự trong cùng task 1, không phải bắt đầu song song bốn task.
- Cách thực hiện đã được người dùng chọn: từng phần nối tiếp trong chat này, có test và bằng chứng, review độc lập trước mỗi commit. Không push hoặc mở PR nếu chưa có cho phép riêng.
