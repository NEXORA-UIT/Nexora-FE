# Đặc tả thiết kế `NEXORA-UIT/Nexora-FE#16` — Giao diện xem, chỉnh sửa và duyệt đề xuất HITL

- **Issue:** `NEXORA-UIT/Nexora-FE#16` (`[WS-4] Xây dựng giao diện xem, chỉnh sửa và duyệt đề xuất HITL`)
- **Branch:** `feat/ws4-fe-hitl-review` (từ `staging` @ `cab4ee1`)
- **Phạm vi:** Thuần Frontend (`NEXORA-UIT/Nexora-FE`). Các đề xuất nâng cấp Backend được ghi riêng tại [`docs/handoffs/backend-followups-after-fe-13-15-16.md`](../../../../docs/handoffs/backend-followups-after-fe-13-15-16.md).
- **Đối chiếu contract Backend:** `NEXORA-UIT/be@c33b333` (`src/modules/ai/routes/index.ts`, `src/modules/ai/services/ai-proposal.service.ts`, `prisma/schema.prisma`).
- **Quy tắc ngôn ngữ:** UI copy, thông báo lỗi, code, identifier và test bằng tiếng Anh; spec/plan/PR description bằng tiếng Việt.

---

## 1. Mục tiêu & Ràng buộc đã chốt (`/grill-me`)

Cho phép **Owner/PM** xem lý do AI đề xuất (`reason` / `summary`), cảnh báo phân công (`assignmentWarning`), giữ lại một phần batch (partial approval), chỉnh sửa `editedPayload` trong phạm vi 7 action type với dữ liệu list/member thật của board, rồi **Approve** hoặc **Reject** an toàn với `Idempotency-Key`. **Member** vẫn đọc được toàn bộ đề xuất ở chế độ read-only.

### Quyết định đã chốt (Q1–Q6)
1. **3 vị trí hiển thị:**
   - Thay `ProposalSummarySlot` mặc định bằng `ProposalReviewCard` thông qua prop `renderProposals` trong **`AiAssistantPage`** (conversation view).
   - Truyền `proposals` + `renderProposals` vào **`AiCopilotDrawer`**.
   - Thêm ngăn/panel **`Proposals`** cấp Board trong `AiAssistantPage` (mặc định lọc `PENDING`, chuyển được sang `ALL` / `APPROVED` / `REJECTED` / `EXPIRED`) để duyệt cả proposal cũ hoặc tạo từ hội thoại khác.
2. **7 `AiActionType` & chỉnh sửa `editedPayload` / Partial Approval:**
   - Hỗ trợ đủ: `CREATE_CARD`, `CREATE_CARDS_BATCH`, `BREAKDOWN_CARD_TASKS`, `RESCHEDULE_CARD`, `REASSIGN_CARD`, `MOVE_CARD`, `LINK_DEPENDENCIES`.
   - Giữ nguyên key gốc của BE (`items` vs `cards`, `items` vs `tasks`, `dependsOnCardIds` vs `links`).
   - Batch actions (`CREATE_CARDS_BATCH`, `BREAKDOWN_CARD_TASKS`, `LINK_DEPENDENCIES`): checkbox bật/tắt từng item, bắt buộc giữ ≥ 1 item (nếu bỏ hết thì khoá nút Approve và nhắc user chọn ít nhất 1 mục hoặc Reject).
   - Field chỉnh sửa được qua `ProposalCardEditRow`: `title`, `description`, `priority` (`LOW`/`MEDIUM`/`HIGH`/`URGENT`), `listId`/`targetListId` (chọn từ active lists của board), `startDate`/`dueDate` (`YYYY-MM-DD`), `assigneeIds` (chọn từ members/owners của board).
   - `cardId` / `dependsOnCardId` hiển thị key/title thẻ (tra từ `cardApi.getBoardCards`), **chỉ đọc** để tránh sai UUID.
3. **Vòng đời `Idempotency-Key` & Replay:**
   - Tạo `crypto.randomUUID()` cho mỗi bộ `(proposalId, decision, canonicalPayloadHash)` mới (nếu `crypto.randomUUID` không khả dụng trong môi trường cũ thì fallback an toàn sinh UUID v4 hợp lệ).
   - Giữ nguyên key khi retry do lỗi mạng / timeout / 5xx với cùng `(decision, editedPayload)`; tạo key mới khi đổi `decision` hoặc chỉnh sửa `editedPayload`.
   - Khoá nút khi đang submit (chống double-click).
   - Khi response trả `idempotentReplay: true`, hiển thị banner `"Already executed (idempotent replay)"` kèm kết quả từ `decisionResultJson` và khoá Approve/Reject.
4. **Quyền `Member` vs `Owner/PM` & ma trận lỗi:**
   - Kiểm tra quyền ghi (`canDecideProposals`): `isWorkspaceOwner || boardRole === "PM"`. `MEMBER`/`VIEWER` xem read-only kèm thông báo `"Only board Owners or PMs can approve or reject proposals."` (ẩn/disable nút Edit, Approve, Reject).
   - API lỗi **không bao giờ** chuyển trạng thái sang thành công. Xử lý rõ theo code:
     - `VALIDATION_ERROR` (400): giữ editor mở để user sửa payload.
     - `FORBIDDEN` (403): khoá thao tác duyệt trên thẻ này kèm thông báo thiếu quyền.
     - `NOT_FOUND` (404): hiển thị lỗi nguồn/proposal không còn tồn tại + nút `Refresh`.
     - `OCC_CONFLICT` (409): cảnh báo dữ liệu card đã thay đổi trên board + nút `Refresh Proposals`.
     - `DEPENDENCIES_UNSATISFIED` (409): cảnh báo không thể chuyển sang `DONE` vì dependency chưa hoàn thành; giữ editor để đổi list khác hoặc Reject.
     - `PROPOSAL_ALREADY_DECIDED` (409): tự refresh proposal/list, khoá Approve/Reject.
     - `PROPOSAL_EXPIRED` (410): tự refresh, chuyển badge sang `EXPIRED`, khoá Approve/Reject.
     - `AI_SERVICE_DISABLED` (503): set `aiDisabledMessage` trên store, khoá Approve/Reject, **vẫn cho đọc** danh sách proposal (`GET /proposals` không bị chặn bởi Kill-Switch).
5. **Đọc phòng thủ `reason`/`assignmentWarning` & Realtime:**
   - Đọc `reason` (`reason` / `rationale`) và `assignmentWarning` (`assignmentWarning` / `assignment_warning`) từ top-level proposal, `payloadJson`, hoặc từng item batch; ẩn gọn nếu không có.
   - Subscribe `AI_PROPOSAL_UPDATED` qua `useRealtime()` khi mở `AiAssistantPage` hoặc `AiCopilotDrawer` (lọc theo `boardId`, tự refresh `proposalsByBoard` và conversation đang mở).
   - Hiển thị tóm tắt `decisionResultJson` sau khi `APPROVED`/`REJECTED` (ví dụ: mã `CARD-042`, số card/task/dependency đã tạo, hoặc liên kết tới card trên board).
6. **Ranh giới PR:** Thuần FE (`NEXORA-UIT/Nexora-FE`), 0 thay đổi BE.

### Quyết định bổ sung đã chốt qua `/grill-me` vòng 2
7. **Layout `BoardProposalsPanel`:** Slide-over drawer bên phải trên desktop (giữ nguyên chat context phía sau), full-screen sheet trên mobile.
8. **Chế độ Edit mặc định trên `ProposalReviewCard`:** Luôn hiển thị summary + checkbox batch items (với batch actions) khi `PENDING`; phần chỉnh sửa fields chi tiết thu gọn mặc định và mở khi bấm `"Edit"`.
9. **Fail-closed kiểm tra quyền:** Ẩn/khoá `Approve`, `Reject`, và `Edit` cho tới khi `roleResolved === true` (hiện `"Checking permissions..."`); nếu request lấy role/members thất bại thì giữ nguyên read-only.
10. **Phạm vi lưu `Idempotency-Key`:** Chỉ lưu in-memory trong Zustand store (tự xoá khi `clearAuth` / `resetStore` / reload trang; BE vẫn đảm bảo chống double-execute qua unique `idempotencyKey` và atomic claim).
11. **Xác nhận thao tác:** `Approve` gửi thẳng 1-click; `Reject` dùng inline confirm (`Confirm Reject` / `Cancel`), không mở modal nặng đè lên drawer/chat.
12. **Phản hồi realtime `AI_PROPOSAL_UPDATED`:** Luôn âm thầm refresh danh sách & badge; chỉ hiện info toast nhẹ khi trạng thái đổi từ bên ngoài (không phải do request submit đang hoạt động của chính user).
13. **Gửi `editedPayload` tối giản:** Chỉ gửi `editedPayload` khi người dùng thực sự sửa ít nhất 1 field hoặc bỏ chọn item trong batch; nếu không chỉnh gì thì bỏ trống `editedPayload` trong request body.

---

## 2. Kiến trúc & Ranh giới File

### 2.1 Types (`src/types/ai.ts`)
- Bổ sung `AiActionType` union đúng 7 giá trị enum BE.
- Mở rộng `AiProposalSummary` thêm optional fields thật của Prisma: `decidedBy`, `decidedAt`, `editedPayload`, `decisionResultJson`, `idempotencyKey`, `reason`, `assignmentWarning`.
- Thêm `AiProposalDecision = "APPROVE" | "REJECT"`, `DecideProposalRequest`, `DecideProposalResponse` (`{ proposal, result, idempotentReplay }`), `AiProposalUpdatedEventPayload` (`{ boardId, proposalId, status }`), `AiProposalFilterStatus = "ALL" | AiProposalStatus`.

### 2.2 API (`src/apis/ai.api.ts`)
- Mở rộng `listProposals(boardId, status?: AiProposalStatus)` (bỏ truyền `params` khi xem `ALL`).
- Thêm `decideProposal(boardId, proposalId, payload, idempotencyKey)`:
  - `POST /boards/${encodeURIComponent(boardId)}/ai/proposals/${encodeURIComponent(proposalId)}/decide`
  - Header: `{ "Idempotency-Key": idempotencyKey }` (truyền `idempotencyKey` trong header, không nhồi thừa vào body nếu không cần — BE đọc `request.header('idempotency-key')`).
  - Trả `DecideProposalResponse`.

### 2.3 Helpers thuần (`src/components/ai-copilot/proposal-utils.ts`)
Đóng gói toàn bộ logic không gắn UI để dễ test đơn vị:
- `extractProposalMeta(proposal)`: lấy `reason`, `assignmentWarning`, `isExpiredLocally(expiresAt)`.
- `buildInitialDraft(actionType, payloadJson)`: tạo draft có cấu trúc cho đủ 7 action types, giữ nguyên cờ key gốc (`items` vs `cards`, `items` vs `tasks`, `dependsOnCardIds` vs `links`).
- `buildEditedPayload(draft)`: chuyển draft đã chỉnh/chọn lọc về đúng JSON schema của BE (trả `null` nếu batch rỗng — để khoá Approve).
- `canonicalizePayload(decision, editedPayload)`: chuỗi ổn định (sort object keys) để hash/so sánh cho `Idempotency-Key`.
- `isProposalActionable(proposal, canDecide, aiDisabled)`: quyết định trạng thái editable/actionable.
- `formatDecisionResult(actionType, result)`: trả chuỗi tóm tắt ngắn gọn + link card (nếu có `card.id`/`cardId`).
- `mapProposalError(err)`: ánh xạ mã lỗi BE → `{ kind, message, shouldRefresh, lockActions, disableAi }`.

### 2.4 Store (`src/stores/ai-copilot.store.ts`)
Mở rộng `useAiCopilotStore` (không phá vỡ API cũ):
- State mới:
  - `allProposalsByBoard: Record<string, AiProposalSummary[]>` (danh sách đầy đủ phục vụ tab `Proposals` với filter `ALL`/`PENDING`/`APPROVED`/`REJECTED`/`EXPIRED`).
  - `isLoadingProposals: boolean`
  - `decidingProposalIds: string[]` (khoá double-click theo từng proposalId).
  - `proposalErrors: Record<string, ProposalActionError>` (lưu lỗi/banner riêng theo proposalId, xoá khi thành công hoặc refresh).
  - `proposalReplays: Record<string, boolean>` (đánh dấu các proposal vừa trả `idempotentReplay: true`).
  - `idempotencyKeys: Record<string, { signature: string; key: string }>` (lưu theo `proposalId`; reset khi `clearAuth` / `resetStore`).
  - `boardMetaByBoard: Record<string, { lists: KanbanList[]; members: BoardMember[]; cards: KanbanCard[]; canDecide: boolean; roleResolved: boolean }>` (cache metadata board để edit dropdown & kiểm tra quyền `OWNER`/`PM`).
- Actions mới:
  - `loadBoardProposals(boardId, status?: AiProposalFilterStatus)`: cập nhật `allProposalsByBoard[boardId]`, đồng thời nếu `status === "PENDING"` hoặc `"ALL"` thì đồng bộ lại `proposalsByBoard[boardId]` (pending subset) và `pendingProposalCount`.
  - `loadBoardProposalMeta(boardId)`: gọi song song `listApi.getBoardLists`, `boardApi.getBoardMembers`, `cardApi.getBoardCards` (có `includeArchived: false`) + xác định `canDecide` từ `useWorkspaceStore` (`OWNER`) hoặc `members` (`role === "PM" || "OWNER"`). Bọc `Promise.allSettled` để 1 endpoint lỗi (vd `cards`) không làm gãy quyền duyệt hoặc dropdown list/member.
  - `decideProposal(boardId, proposalId, decision, editedPayload?)`:
    - Chặn nếu đang ở `decidingProposalIds`.
    - Tính `signature = canonicalizePayload(decision, editedPayload)`; tái sử dụng `key` nếu `signature` khớp, ngược lại tạo `key = generateIdempotencyKey()`.
    - Gọi `aiApi.decideProposal(...)`.
    - Thành công: xoá `idempotencyKeys[proposalId]` & `proposalErrors[proposalId]`, ghi `proposalReplays[proposalId]` nếu `idempotentReplay`, cập nhật đồng bộ proposal vào `proposalsByConversation`, `allProposalsByBoard`, `proposalsByBoard` và `pendingProposalCount` (giữ cách ly `authSession` + `activeBoardId`).
    - Lỗi:
      - Giữ nguyên `idempotencyKeys[proposalId]` khi là lỗi mạng / timeout / 5xx (trừ `AI_SERVICE_DISABLED` / `409` / `410` / `403` / `400`).
      - Ghi `proposalErrors[proposalId] = mapProposalError(err)`.
      - Nếu `disableAi` (`503 AI_SERVICE_DISABLED`): set `aiDisabledMessage`.
      - Nếu `shouldRefresh` (`PROPOSAL_ALREADY_DECIDED`, `PROPOSAL_EXPIRED`, `NOT_FOUND`): tự gọi lại `loadBoardProposals(boardId)` và `loadPendingProposals(boardId)` (+ refresh conversation đang mở nếu có).
      - Throw không cần thiết nếu UI đọc từ store, trả `{ ok, response?, error? }` rõ ràng.
  - `handleProposalUpdatedEvent(payload: AiProposalUpdatedEventPayload)`: khi nhận event `AI_PROPOSAL_UPDATED` khớp `activeBoardId`, refresh `loadPendingProposals(boardId)`, `loadBoardProposals(boardId)` (nếu đang mở/đã tải) và cập nhật status nếu proposal nằm trong `proposalsByConversation`.

### 2.5 Components (`src/components/ai-copilot/`)
- **`ProposalCardEditRow.tsx`** *(mới)*:
  - Render 1 item có thể sửa cho từng loại:
    - Thẻ tạo mới (`CREATE_CARD`, item trong `CREATE_CARDS_BATCH`): checkbox (nếu batch), `title`, `description`, `priority`, `listId` dropdown, `startDate`/`dueDate`, multi-select `assigneeIds`, hiện `assignmentWarning` nếu có.
    - Task con (`BREAKDOWN_CARD_TASKS`): checkbox, `title` editable.
    - Dependency link (`LINK_DEPENDENCIES`): checkbox, hiển thị `<CardKey> Title → depends on → <CardKey> Title` (read-only labels từ board cards).
    - `RESCHEDULE_CARD`: `card` read-only, `startDate`, `dueDate`.
    - `REASSIGN_CARD`: `card` read-only, multi-select `assigneeIds` + `assignmentWarning`.
    - `MOVE_CARD`: `card` read-only, `targetListId` dropdown (cảnh báo nhẹ nếu cột đích có `statusGroup === "DONE"`).
- **`ProposalReviewCard.tsx`** *(mới)*:
  - Header: action type badge (7 loại rõ màu/nhãn), status badge (`PENDING` / `APPROVED` / `REJECTED` / `EXPIRED`), TTL countdown / `"Expired"` indicator.
  - Body: `summary`, `reason` (nếu có), `assignmentWarning` alert (nếu có), danh sách `ProposalCardEditRow` (toggle Edit mode cho Owner/PM, read-only cho Member hoặc non-PENDING).
  - Banners: `Member read-only`, `idempotentReplay`, `decisionResultJson` summary (có link tới `/boards/:boardId?cardId=...` khi tạo/sửa thẻ), lỗi theo từng error code (`OCC_CONFLICT` có nút `Refresh Proposals`, `DEPENDENCIES_UNSATISFIED`, `PROPOSAL_EXPIRED`, `PROPOSAL_ALREADY_DECIDED`, `FORBIDDEN`, `AI_SERVICE_DISABLED`).
  - Footer actions: `Approve` (hoặc `Approve Selected (n/total)` với batch), `Reject`, `Retry` (giữ nguyên `Idempotency-Key` sau lỗi mạng/5xx), `Reset edits`.
- **`BoardProposalsPanel.tsx`** *(mới)*:
  - Drawer/panel bên phải hoặc tab `Proposals` trong `AiAssistantPage` với filter pills (`PENDING`, `ALL`, `APPROVED`, `REJECTED`, `EXPIRED`), badge đếm pending, nút `Refresh`, loading/empty/error states, render danh sách `ProposalReviewCard`.
- **`index.ts`**: export `ProposalReviewCard`, `ProposalCardEditRow`, `BoardProposalsPanel`, `proposal-utils`.

### 2.6 Tích hợp UI & Realtime
- **`AiAssistantPage.tsx`**:
  - Nút `Proposals (N)` trên header mở `BoardProposalsPanel` (cũng xem được khi `AI_SERVICE_DISABLED` vì `GET /proposals` không bị chặn!).
  - Gắn `renderProposals` dùng `ProposalReviewCard` cho cả message-level và conversation-level proposals.
  - Gọi `loadBoardProposalMeta(currentBoardId)` khi có board active.
  - Subscribe `AI_PROPOSAL_UPDATED` qua `useRealtime()` (`client.onEvent((event) => ...)`).
- **`AiCopilotDrawer.tsx`**:
  - Truyền `proposals` (của `activeConversationId`) + `renderProposals` dùng `ProposalReviewCard` (compact variant).
  - Subscribe `AI_PROPOSAL_UPDATED` và nạp `loadBoardProposalMeta(boardId)` khi mở drawer.

---

## 3. Kế hoạch kiểm thử (TDD)
1. **`src/components/ai-copilot/__tests__/proposal-utils.test.ts`**: test cả 7 action types (`items`/`cards`, `items`/`tasks`, `dependsOnCardIds`/`links`), partial batch (rỗng → `null`), `canonicalizePayload`, `extractProposalMeta`, `formatDecisionResult`, `mapProposalError` cho đủ 8 error code.
2. **`src/apis/__tests__/ai.api.test.ts`**: test `decideProposal` gửi đúng header `Idempotency-Key`, body `{ decision, editedPayload }`, parse `idempotentReplay`, và `listProposals` không truyền `status` khi xem `ALL`.
3. **`src/stores/__tests__/ai-copilot.store.test.ts`**:
   - Giữ nguyên `Idempotency-Key` khi retry lỗi mạng/5xx, tạo key mới khi đổi `decision` hoặc `editedPayload`.
   - Double-click lock (`decidingProposalIds`).
   - Replay response (`idempotentReplay: true`) lưu `proposalReplays` và đồng bộ `pendingProposalCount`.
   - Lỗi `OCC_CONFLICT`, `PROPOSAL_ALREADY_DECIDED`, `PROPOSAL_EXPIRED`, `DEPENDENCIES_UNSATISFIED`, `FORBIDDEN`, `AI_SERVICE_DISABLED`.
   - `handleProposalUpdatedEvent` refresh đúng board.
4. **`src/components/ai-copilot/__tests__/ProposalReviewCard.test.tsx`**:
   - Render đủ 7 action types với `reason` và `assignmentWarning`.
   - Partial approval checkbox (`CREATE_CARDS_BATCH`, `BREAKDOWN_CARD_TASKS`, `LINK_DEPENDENCIES`), disable Approve khi chọn 0 item.
   - Chỉnh sửa fields & chọn list/member từ board.
   - Chế độ Member read-only (không có nút Approve/Reject).
   - Các banner replay / conflict / expired / forbidden / kill-switch / dependencies unsatisfied.
5. **`src/pages/ai/__tests__/AiAssistantPage.test.tsx`**: mở tab/panel `Proposals`, chuyển filter, nhận event `AI_PROPOSAL_UPDATED` qua mocked `useRealtime`, và kiểm tra `AI_SERVICE_DISABLED` vẫn xem được danh sách proposal nhưng khoá nút duyệt.
6. **Quality gates bắt buộc:** `npm run typecheck`, `npx eslint` (files mới/sửa), `npm test -- --run --pool=forks`, `npm run build`.
