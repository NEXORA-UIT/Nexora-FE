# Thiết kế Kỹ thuật — `NEXORA-UIT/Nexora-FE#15`: Hoàn thiện AI Assistant với Hội thoại, Streaming và Citation

- **Issue:** `NEXORA-UIT/Nexora-FE#15` (`[WS-4] Hoàn thiện AI Assistant với hội thoại, streaming và citation`)
- **Nhánh:** `feat/ws4-fe-ai-assistant` (từ `staging` @ `389a522`)
- **Backend contract đối chiếu:** `NEXORA-UIT/be@staging` (`7a727da` — `src/modules/ai/routes/index.ts`, `src/modules/ai/services/ai-agent.service.ts`)
- **Trạng thái:** Đã chốt toàn bộ 8 quyết định qua `/grill-me` (Round 1 + Round 2)

---

## 1. Mục tiêu & Ranh giới

Chuyển toàn bộ **AI Assistant** (`AiAssistantPage`) và **AI Copilot Drawer** (`AiCopilotDrawer`) từ lời gọi trực tiếp `/ai-service/v1/agent/chat` + `VITE_AI_SERVICE_KEY` sang **Express public API `/api/v1/boards/:boardId/ai/*`**, bổ sung quản lý hội thoại (`ConversationSidebar`), SSE streaming có phân biệt message tạm và message đã lưu (`persisted`), render Markdown an toàn bằng `react-markdown`, `InlineDocBadge` (`[S1]`) / `InlineCardBadge` (`[C1]`) có kiểm tra nguồn, nhận `seedContext` từ Knowledge Base (`FE#13`), gỡ nhãn `Not ready` / `not implemented` ở điều hướng, và chừa slot tích hợp HITL Proposal sạch cho `FE#16`.

### Ràng buộc
- **Dependency mới duy nhất được duyệt:** `react-markdown` và `remark-gfm` (**không** bật `rehype-raw`, chống XSS tuyệt đối).
- **100% tiếng Anh** cho UI copy, thông báo lỗi, và mã nguồn; **0 `any`** trong tất cả file AI đã chạm.
- **Xóa sạch** `VITE_AI_SERVICE_KEY` và `aiClient` `/ai-service` khỏi `src/apis/ai.api.ts`.
- **Không chạm** các file đang nằm trong `PR #19` (`BoardDetailPage`, `KanbanBoard`, `SystemAdminPage`...).

---

## 2. Hợp đồng Backend `/api/v1` (khớp `be@7a727da`)

| Method & Endpoint | Request / Query | Response / SSE Events |
| :--- | :--- | :--- |
| `GET /boards/:boardId/ai/conversations` | — | `{ success: true, data: AiConversationSummary[] }` (max 50, `updatedAt DESC`, loại bỏ `__KB_RAG_HISTORY__`) |
| `POST /boards/:boardId/ai/conversations` | `{ title?: string }` | `201 { success: true, data: AiConversationSummary }` |
| `GET /boards/:boardId/ai/conversations/:conversationId` | — | `{ success: true, data: AiConversationDetail }` (gồm `messages[]` ASC và `proposals[]` DESC) |
| `DELETE /boards/:boardId/ai/conversations/:conversationId` | — | `{ success: true, data: { id, deleted: true } }` |
| `POST /boards/:boardId/ai/chat` | `{ question, conversationId?, topK?, githubEnabled? }` | SSE `text/event-stream`: `status`/`step`/`tool_call`, `delta { text }`, `done { answer, status, citations, referenced_cards, execution_steps, proposed_actions/proposals }`, **`persisted { conversationId, messageId, proposalIds }`**, `error { code, detail/message }` |
| `GET /boards/:boardId/ai/proposals?status=PENDING` | `status?: PENDING\|APPROVED\|REJECTED\|EXPIRED` | `{ success: true, data: AiProposalSummary[] }` |
| `GET /documents/:documentId/download` | — | Binary + RFC 5987 UTF-8 `Content-Disposition` (dùng cho xem nhanh tài liệu khi bấm `[S1]`) |

### Quy tắc SSE & Auth an toàn trong `ai.api.ts`
1. `streamAgentChat(boardId, payload, callbacks, { signal })` dùng `fetch` với `Authorization: Bearer <accessToken>` và `Accept: text/event-stream`.
2. **Pre-flight `401` retry đúng 1 lần:** hủy `response.body?.cancel?.()`, gọi `apiClient.get("/auth/me")`, kiểm tra `signal?.aborted` và `isCurrentAuthSession(session)` (từ `@/utils/auth-session-generation`) trước khi retry. Nếu session đổi → ném `ApiError(..., "AUTH_SESSION_CHANGED", 409)`.
3. Kiểm tra `Content-Type` phải chứa `text/event-stream` (ngược lại ném `AI_STREAM_INVALID`).
4. Parser SSE hỗ trợ chunk bị cắt giữa chừng và CRLF (`\r\n\r\n`), flush `decoder.decode()` + trailing buffer khi EOF. Nếu stream đóng không có `done` và không có `error` (và không phải user abort) → ném `AI_STREAM_INCOMPLETE`.
5. Parse linh hoạt cả `snake_case` lẫn `camelCase` cho citations (`document_id`/`documentId`, `chunk_id`/`chunkId`, `file_name`/`fileName`/`source_title`, `page_number`/`page`, `snippet`, `label`) và referenced cards (`label`, `card_id`/`cardId`, `title`, `status`, `list_name`/`listName`).

---

## 3. Kiến trúc State (`useAiCopilotStore`)

### Trạng thái chính
- **Context:** `activeBoardId`, `activeConversationId` (`null` = hội thoại mới chưa tạo trên server), `isOpen` (cho `AiCopilotDrawer`).
- **Hội thoại:** `conversations: AiConversationSummary[]`, `isLoadingConversations`, `conversationsError`, `deletingConversationIds: string[]`.
- **Tin nhắn:** `messages: ChatMessage[]`, `isLoadingMessages`, `messagesError`.
  - Mỗi `ChatMessage` có: `id`, `sender` (`"user" | "assistant"`), `text`, `timestamp`, `status` (`"answered" | "insufficient_evidence" | "error"`), `isStreaming?: boolean`, `isPersisted?: boolean`, `stopped?: boolean`, `citations?: AiCitation[]`, `referencedCards?: ReferencedCard[]`, `executionSteps?: string[]`, `proposalIds?: string[]`.
- **Streaming:** `isThinking` (đang stream), `thinkingStep: string | null`, `chatError: string | null`, `aiDisabledMessage: string | null`.
- **Proposals (dùng chung cho `FE#16`):** `proposalsByBoard: Record<string, AiProposalSummary[]>`, `proposalsByConversation: Record<string, AiProposalSummary[]>`, `pendingProposalCount: number` (và helper tính pending count theo từng conversation).

### Quy tắc cô lập & Lifecycle
- **Mọi async action** (`loadConversations`, `createConversation`, `selectConversation`, `deleteConversation`, `sendMessage`, `loadPendingProposals`) bắt buộc giữ `session = captureAuthSession()`, `requestSeq` riêng, và kiểm tra `isCurrentAuthSession(session) && get().activeBoardId === boardId` trước khi ghi state.
- **Đổi Board (`setActiveBoardId`):** abort `AbortController` đang chạy, tăng `conversationsSeq`/`messagesSeq`/`chatSeq`/`proposalsSeq`, xóa sạch `conversations`, `activeConversationId`, `messages`, `chatError`, `aiDisabledMessage`, rồi tải `loadConversations(boardId)` + `loadPendingProposals(boardId)`.
- **Đổi hội thoại (`selectConversation`):** abort stream đang chạy, đặt `activeConversationId`, tải `getConversation(boardId, conversationId)`, map `messages` (`isPersisted: true`) và `proposals`.
- **Event `persisted`:** cập nhật `activeConversationId` (nếu là hội thoại mới được tạo ở BE), **thay thế ID tạm của streaming message bằng `messageId` thật**, đặt `isPersisted: true`, gắn `proposalIds`, refresh `loadConversations(boardId)` (để sidebar cập nhật tiêu đề/thứ tự) và nếu `proposalIds.length > 0` thì gọi `loadPendingProposals(boardId)` (và refresh conversation proposals).
- **Bấm `Stop` (`cancelStream`):** abort `AbortController` ngay; nếu assistant message đang stream đã có text non-empty thì giữ lại text đó với `isStreaming: false, isPersisted: false, stopped: true` (badge **`Stopped`**); nếu text rỗng thì gỡ placeholder đi.
- **Logout / đổi tài khoản:** đăng ký `subscribeAuthSessionChange(() => useAiCopilotStore.getState().resetStore())`.
- **`503 AI_SERVICE_DISABLED`:** đặt `aiDisabledMessage`, khóa ô nhập và nút tạo hội thoại, hiển thị banner kèm nút **`Try again`** (`clearAiDisabledMessage()`).
- **Backward compatibility cho `AiCopilotDrawer`:** giữ các action `openDrawer`, `closeDrawer`, `toggleDrawer`, `setActiveBoardId`, `sendMessage`, `cancelStream`, `clearActiveConversation` để `AiCopilotDrawer` chạy liền mạch qua Express SSE mà không cần sửa `BoardDetailPage`.

---

## 4. Kiến trúc Giao diện & Components

### 4.1. `ConversationSidebar` (`src/components/ai-copilot/ConversationSidebar.tsx`)
- Cột trái cố định trên desktop (`w-72`), drawer/collapsible panel gọn trên mobile (`< lg`) có nút mở từ header.
- Nút **`New conversation`** (bị khóa khi `aiDisabledMessage` hoặc `!activeBoardId`).
- Danh sách hội thoại của Board hiện tại: tiêu đề (`line-clamp-1`), thời gian cập nhật, **badge số proposal `PENDING`** của hội thoại đó (nếu > 0).
- **Xóa hội thoại inline:** bấm icon xóa → đổi thành nút **`Confirm`** / **`Cancel`** ngay trên dòng đó, khóa nút khi `deletingConversationIds.includes(id)`. Xóa trúng hội thoại đang mở → reset về hội thoại mới.
- Hiển thị đầy đủ loading, empty, và error + nút `Retry`.

### 4.2. `ChatMessageItem` + `MarkdownRenderer` + `InlineDocBadge`
- Dùng `react-markdown` + `remark-gfm` (không `rehype-raw`), tùy biến styling gọn cho headings, lists, tables, blockquotes, inline/block code, links (`target="_blank" rel="noopener noreferrer"` và chỉ cho phép `http:`/`https:`/`mailto:`).
- Phân tích token tham chiếu inline trong đoạn text:
  - **`[C1]`, `[C2]`...:** render `InlineCardBadge` (chỉ clickable nếu tìm thấy trong `message.referencedCards` có `card_id` hợp lệ → mở `/boards/:boardId?cardId=...`; nếu không khớp nguồn thì render badge xám vô hiệu + tooltip `"Source card unavailable"`).
  - **`[S1]`, `[S2]`...:** render **`InlineDocBadge`** mới (`src/components/ai-copilot/InlineDocBadge.tsx`). Map theo chỉ số 1-based hoặc `label` trong `message.citations`:
    - Có `documentId` hợp lệ → bấm mở **Quick Document Preview Drawer** (`AiDocumentPreviewDrawer`) tải trực tiếp `GET /api/v1/documents/:documentId/download` (PDF `#page=N` + kiểm tra MIME `application/pdf` + `revokeObjectURL`, TXT `<pre>` cắt 200 KB UTF-8 `{ stream: true }`, DOCX download; lỗi `404`/`403` hiện thông báo `"Source document is no longer available."`).
    - Không khớp citation hoặc thiếu `documentId` → hiện toast `"Source document is no longer available."` (không crash).
- Phân biệt rõ trạng thái message:
  - **Đang stream (`isStreaming: true`):** hiện cursor/badge `"Streaming..."` và nút `Stop` ở `ChatInputBar`.
  - **Bị dừng (`stopped: true`):** hiện badge `"Stopped"` (chưa lưu vào lịch sử).
  - **Đã lưu (`isPersisted: true`):** dùng `messageId` thật từ event `persisted` làm key/data-attribute.
- **Proposal Slot cho `FE#16`:** `ChatMessageItem` nhận `proposals?: AiProposalSummary[]` và optional prop `renderProposals?: (proposals: AiProposalSummary[]) => React.ReactNode`. Mặc định render `ProposalSummarySlot` gọn (hiển thị `actionType`, `summary`, badge `PENDING/APPROVED/REJECTED/EXPIRED`) để `FE#16` thay thế bằng bộ Review/Edit/Approve mà không sửa layout.

### 4.3. `AiAssistantPage` (`src/pages/ai/AiAssistantPage.tsx`)
- Layout 2 phần: `ConversationSidebar` (trái) + Main Chat Panel (phải), responsive hoàn chỉnh cho mobile.
- Lọc chỉ **active boards** (`b.status !== "archived"`); nếu workspace có 0 active board thì gọi `clearActiveBoard()`.
- **Nhận `seedContext` từ Knowledge Base (`FE#13`):** đọc `location.state?.seedContext` (`{ boardId, question, citations }`):
  - Chuyển đúng `boardId` (nếu có), hiển thị **Seed Context Banner** trên ô nhập (kèm câu hỏi và tên các tài liệu trích dẫn + nút `Dismiss`), **prefill câu hỏi vào `ChatInputBar`** (không tự gửi ngầm), và `navigate(..., { replace: true, state: null })` để F5 không lặp lại.
- Banner **`503 AI_SERVICE_DISABLED`** kèm nút **`Try again`**; banner **`chatError`** rõ ràng ngay trên ô nhập.
- Cleanup unmount: gọi `cancelStream()`.

### 4.4. Gỡ nhãn `Not ready` / `not implemented`
- [Sidebar.tsx](file:///d:/Document/TÀI LIỆU ĐỒ ÁN 1/Nexora/Frontend/src/components/navigation/Sidebar.tsx): xóa `aria-label="AI Assistant (not implemented yet)"` và badge `Not ready`; thêm active highlight giống `Knowledge Base` (`isAssistantActive = location.pathname.startsWith(ROUTES.AI_ASSISTANT)`).
- [LandingFooter.tsx](file:///d:/Document/TÀI LIỆU ĐỒ ÁN 1/Nexora/Frontend/src/components/landing/LandingFooter.tsx): đổi `AI Assistant · not implemented` thành `AI Assistant`.
- Kiểm tra `MobileNavDrawer.tsx`: đảm bảo không còn nhãn `Not ready` / `not implemented` và có link `AI Assistant` hoạt động bình thường.
- Cập nhật `Navigation.test.tsx` và `LandingNavigation.test.tsx`.

---

## 5. Chiến lược Kiểm thử & Quality Gates
- **API tests (`ai.api.test.ts`):** 6 endpoint Express `/api/v1`, SSE `delta` → `done` → `persisted` (chunk cắt giữa chừng + CRLF), EOF không có `done`/`error` → `AI_STREAM_INCOMPLETE`, non-SSE → `AI_STREAM_INVALID`, retry `401` pre-flight đúng 1 lần + hủy khi đổi session, `503 AI_SERVICE_DISABLED`.
- **Store tests (`ai-copilot.store.test.ts`):** tạo/mở/xóa hội thoại, stream cập nhật messageId + proposalIds khi nhận `persisted`, `cancelStream` giữ partial text với `stopped: true`, đổi Board/hội thoại/logout abort stream & không rò message, `503 AI_SERVICE_DISABLED` + `clearAiDisabledMessage`, pending proposal count.
- **Component & Page tests:** `ConversationSidebar.test.tsx` (inline delete confirm, pending badge, create/select), `ChatMessageItem.test.tsx` (Markdown GFM không chạy raw HTML `<script>`, `[C1]` & `[S1]` có kiểm tra nguồn, streaming/stopped/persisted states, proposal slot), `AiAssistantPage.test.tsx` (nhận `seedContext` prefill + banner + clear state, lọc active boards, mobile sidebar toggle, `503` banner, bàn phím Enter/Escape), `AiCopilotDrawer.test.tsx`, `Navigation.test.tsx`, `LandingNavigation.test.tsx`.
- **4 Quality Gates bắt buộc:** `npm run typecheck`, `npm run lint` (0 errors trên file đã chạm), `npm test -- --run --pool=forks`, `npm run build`.
