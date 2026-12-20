# `NEXORA-UIT/Nexora-FE#15` — AI Assistant Conversations, Streaming & Citations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuyển toàn bộ **AI Assistant** (`AiAssistantPage`) và **AI Copilot Drawer** (`AiCopilotDrawer`) sang 6 endpoint Express `/api/v1/boards/:boardId/ai/*` thật, thêm `ConversationSidebar`, SSE streaming phân biệt message tạm/persisted (`persisted { conversationId, messageId, proposalIds }`), Markdown an toàn (`react-markdown` + `remark-gfm`, không `rehype-raw`), `InlineDocBadge` mở xem nhanh tài liệu, nhận `seedContext` từ Knowledge Base, gỡ nhãn `Not ready`/`not implemented`, và cung cấp slot `renderProposals` cho `FE#16`.

**Architecture:** Tách rõ 3 tầng: `ai.api.ts` (REST qua `apiClient` + `fetch` SSE có retry `401` pre-flight 1 lần theo `captureAuthSession`/`isCurrentAuthSession` + EOF guard), `useAiCopilotStore` (cô lập hoàn toàn theo `activeBoardId`/`activeConversationId`/`requestSeq`/session + `AbortController` + pending proposal count), và UI components (`ConversationSidebar`, `ChatMessageItem` Markdown + `InlineDocBadge` + `ProposalSummarySlot`, `AiDocumentPreviewDrawer`, `AiAssistantPage`, `AiCopilotDrawer`).

**Tech Stack:** React 18, TypeScript, Zustand, Tailwind CSS, Lucide Icons, Radix Dialog, Axios (`apiClient`), Fetch ReadableStream SSE, `react-markdown`, `remark-gfm`, Vitest + Testing Library.

**Spec:** [2026-12-20-fe-issue-15-ai-assistant-design.md](../specs/2026-12-20-fe-issue-15-ai-assistant-design.md)

## Global Constraints
- Chỉ cài thêm `react-markdown` và `remark-gfm` (**tuyệt đối không** bật `rehype-raw` hay dùng `dangerouslySetInnerHTML`).
- Copy giao diện, thông báo lỗi, và mã nguồn dùng **100% tiếng Anh**; **0 `any`** trong tất cả file AI đã chạm.
- Xóa sạch `VITE_AI_SERVICE_KEY` và `aiClient` `/ai-service` khỏi `src/apis/ai.api.ts`.
- Không chạm các file đang nằm trong `PR #19` (`BoardDetailPage`, `KanbanBoard`, `SystemAdminPage`, `github.api.ts`...).
- Đảm bảo đủ 4 quality gates: `npm run typecheck`, `npm run lint` (0 errors trên file đã chạm), `npm test -- --run --pool=forks`, `npm run build`.

## Review Focus
1. **SSE bị cắt giữa chừng hoặc trả non-SSE (`text/html`)**: phải báo `AI_STREAM_INCOMPLETE`/`AI_STREAM_INVALID`, xóa trạng thái `isStreaming`, không giữ message lỗi như câu trả lời hoàn chỉnh.
2. **Event `persisted` thay thế ID tạm bằng `messageId` thật & gắn `proposalIds`**: không bao giờ để ID tạm (`stream-...`) còn tồn tại sau khi `persisted` đã về; nếu `proposalIds.length > 0` phải refresh pending proposal count trên `ConversationSidebar`.
3. **Bấm `[S1]`/`[C1]` trỏ tới nguồn bị xóa hoặc sai chỉ số**: không crash; `[S1]` lỗi `404`/`403` hoặc thiếu `documentId` hiện toast `"Source document is no longer available."`; `[C1]` không có trong `referencedCards` hiển thị badge vô hiệu.
4. **Đổi Board, đổi hội thoại, logout, hoặc unmount khi SSE đang chạy**: hủy `AbortController` ngay, chặn mọi callback/response cũ bằng `captureAuthSession()` + `requestSeq`, và xóa sạch dữ liệu cũ (kể cả khi đổi sang workspace 0 board).
5. **Markdown XSS & `javascript:` link**: `<script>`, `<img onerror=...>` phải render dạng text thuần (không chạy HTML); link trong Markdown chỉ cho `http:`/`https:`/`mailto:`.

---

### Task 1: Dependencies (`react-markdown`, `remark-gfm`), AI types & live Express `/api/v1` + SSE API client

**Files:**
- Modify: `package.json`, `package-lock.json`
- Modify: `src/types/ai.ts`
- Modify: `src/apis/ai.api.ts`
- Modify: `src/apis/__tests__/ai.api.test.ts`

**Interfaces:**
- Produces in `src/types/ai.ts`:
  - `AiConversationSummary`, `AiConversationDetail`, `AiPersistedMessageDto`, `AiProposalSummary`, `AiProposalStatus`
  - `AiCitation` (chuẩn hóa `documentId`, `chunkId`, `fileName`, `pageNumber`, `snippet`, `label`)
  - `AiChatStreamCallbacks` (`onStatus`, `onDelta`, `onDone`, `onPersisted`, `onError`)
  - `ChatMessage` (bổ sung `isStreaming?: boolean`, `isPersisted?: boolean`, `stopped?: boolean`, `proposalIds?: string[]`)
  - `AiAssistantSeedContext` (`{ boardId: string; question: string; citations: Array<{ documentId?: string; fileName: string; pageNumber?: number | null; snippet?: string | null }> }`)
- Produces in `src/apis/ai.api.ts`:
  - `parseAiSseFrames(buffer: string)`
  - `aiApi.{ listConversations, createConversation, getConversation, deleteConversation, listProposals, streamAgentChat, downloadDocument }`

- [ ] **Step 1:** Cài `react-markdown` và `remark-gfm` (`npm install react-markdown remark-gfm`).
- [ ] **Step 2:** Viết failing tests trong `src/apis/__tests__/ai.api.test.ts` phủ 6 endpoint Express `/api/v1`, SSE `delta` → `done` → `persisted` (cắt giữa chunk + CRLF), EOF thiếu `done`/`error` → `AI_STREAM_INCOMPLETE`, non-SSE → `AI_STREAM_INVALID`, retry `401` pre-flight đúng 1 lần + hủy khi đổi session, `503 AI_SERVICE_DISABLED`.
- [ ] **Step 3:** Chạy `npm test -- --run --pool=forks src/apis/__tests__/ai.api.test.ts` xác nhận fail.
- [ ] **Step 4:** Cập nhật `src/types/ai.ts` và viết lại `src/apis/ai.api.ts` sạch `any`, gỡ sạch `VITE_AI_SERVICE_KEY` và `/ai-service`.
- [ ] **Step 5:** Chạy test + `npx eslint src/types/ai.ts src/apis/ai.api.ts src/apis/__tests__/ai.api.test.ts` xác nhận PASS, commit `feat(ai): wire Express /api/v1 conversation, proposal, and SSE chat APIs`.

---

### Task 2: Refactor `useAiCopilotStore` with conversations, SSE `persisted`, `Stop`, and session guards

**Files:**
- Modify: `src/stores/ai-copilot.store.ts`
- Modify: `src/stores/__tests__/ai-copilot.store.test.ts`

**Interfaces:**
- Consumes: `aiApi` (Task 1), `captureAuthSession`/`isCurrentAuthSession`/`subscribeAuthSessionChange` (`@/utils/auth-session-generation`), `ApiError` (`@/apis/client`).
- Produces: `useAiCopilotStore` với:
  - `isOpen`, `activeBoardId`, `activeConversationId`, `conversations`, `isLoadingConversations`, `conversationsError`, `deletingConversationIds`
  - `messages`, `isLoadingMessages`, `messagesError`, `isThinking`, `thinkingStep`, `chatError`, `aiDisabledMessage`
  - `proposalsByBoard`, `proposalsByConversation`, `pendingProposalCount`
  - Actions: `openDrawer`, `closeDrawer`, `toggleDrawer`, `setActiveBoardId`, `clearActiveBoard`, `loadConversations`, `createConversation`, `selectConversation`, `startNewConversation`, `deleteConversation`, `sendMessage`, `cancelStream`, `loadPendingProposals`, `clearAiDisabledMessage`, `resetStore`.

- [ ] **Step 1:** Viết failing tests trong `src/stores/__tests__/ai-copilot.store.test.ts` cho: load/create/select/delete conversation, SSE stream thay ID tạm bằng `messageId` thật + gắn `proposalIds` + refresh pending count khi nhận `persisted`, `cancelStream` giữ partial text với `stopped: true` (hoặc gỡ placeholder nếu rỗng), đổi Board/hội thoại/logout abort stream & không rò message, `503 AI_SERVICE_DISABLED` + `clearAiDisabledMessage`, EOF thiếu `done` báo `chatError`.
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Implement `src/stores/ai-copilot.store.ts` (0 `any`, đầy đủ `session` + `requestSeq` + `AbortController` + `subscribeAuthSessionChange`).
- [ ] **Step 4:** Chạy test + `npx eslint src/stores/ai-copilot.store.ts src/stores/__tests__/ai-copilot.store.test.ts` xác nhận PASS, commit `feat(ai): refactor ai-copilot store for live conversations, SSE persisted, and session isolation`.

---

### Task 3: `ConversationSidebar`, `InlineDocBadge`, `AiDocumentPreviewDrawer`, `ProposalSummarySlot`, Markdown `ChatMessageItem` & `ChatInputBar`

**Files:**
- Create: `src/components/ai-copilot/ConversationSidebar.tsx`
- Create: `src/components/ai-copilot/InlineDocBadge.tsx`
- Create: `src/components/ai-copilot/AiDocumentPreviewDrawer.tsx`
- Create: `src/components/ai-copilot/ProposalSummarySlot.tsx`
- Modify: `src/components/ai-copilot/ChatMessageItem.tsx`
- Modify: `src/components/ai-copilot/ChatInputBar.tsx`
- Modify: `src/components/ai-copilot/CitationsBlock.tsx`
- Modify: `src/components/ai-copilot/index.ts`
- Create: `src/components/ai-copilot/__tests__/ConversationSidebar.test.tsx`
- Create: `src/components/ai-copilot/__tests__/ChatMessageItem.test.tsx`

**Interfaces:**
- `ConversationSidebarProps`: `{ conversations, activeConversationId, isLoading, error, deletingIds, pendingCountByConversation, disabled, onSelect, onCreateNew, onDelete, onRetryLoad }`
- `InlineDocBadgeProps`: `{ label: string; documentId?: string; fileName: string; pageNumber?: number | null; available: boolean; onSelect?: () => void }`
- `AiDocumentPreviewDrawerProps`: `{ target: { documentId: string; fileName: string; pageNumber?: number | null } | null; onClose: () => void }` (Radix `DialogContent size="drawer"`, MIME check PDF + `revokeObjectURL`, TXT 200 KB UTF-8 `{ stream: true }`, DOCX download, `404`/`403` error notice)
- `ChatMessageItemProps`: nhận thêm `proposals?: AiProposalSummary[]`, `onSelectDoc?: (citation: AiCitation) => void`, `renderProposals?: (proposals: AiProposalSummary[]) => React.ReactNode`.
- `ChatInputBarProps`: nhận thêm `initialValue?: string`, `onCancel?: () => void` (hiện nút **`Stop`** khi `isThinking`).

- [ ] **Step 1:** Viết failing tests trong `ConversationSidebar.test.tsx` (inline delete confirm + khóa nút chống double-click, pending proposal badge, create/select/retry) và `ChatMessageItem.test.tsx` (Markdown GFM không thực thi `<script>` / `javascript:` link, `[C1]` valid/invalid, `[S1]` valid/missing source, streaming/stopped/persisted indicators, `ProposalSummarySlot` mặc định & custom `renderProposals`).
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Implement 4 component mới + nâng cấp `ChatMessageItem`, `ChatInputBar`, `CitationsBlock`, export ở `index.ts`.
- [ ] **Step 4:** Chạy toàn bộ `src/components/ai-copilot/__tests__` + `eslint` các file đã đụng xác nhận PASS, commit `feat(ai): add ConversationSidebar, Markdown rendering, InlineDocBadge, preview drawer, and proposal slot`.

---

### Task 4: Rebuild `AiAssistantPage` & update `AiCopilotDrawer`

**Files:**
- Modify: `src/pages/ai/AiAssistantPage.tsx`
- Modify: `src/components/ai-copilot/AiCopilotDrawer.tsx`
- Modify: `src/pages/ai/__tests__/AiAssistantPage.test.tsx`
- Modify: `src/components/ai-copilot/__tests__/AiCopilotDrawer.test.tsx`

**Details:**
- `AiAssistantPage`:
  - Layout 2 cột (`ConversationSidebar` trái + Chat chính phải, có nút toggle sidebar drawer trên mobile `< lg`).
  - Lọc active boards (`b.status !== "archived"`); gọi `clearActiveBoard()` khi workspace có 0 active board.
  - Đọc `location.state?.seedContext`: chuyển đúng `boardId`, hiển thị **Seed Context Banner** (có nút `Dismiss`), prefill `ChatInputBar`, và clear `location.state` (`navigate(..., { replace: true, state: null })`).
  - Banner `503 AI_SERVICE_DISABLED` + nút `Try again`; banner `chatError`; mở `AiDocumentPreviewDrawer` khi bấm `[S1]`/citation (hoặc toast `"Source document is no longer available."` nếu thiếu `documentId`); điều hướng `/boards/:boardId?cardId=...` khi bấm `[C1]`.
  - Unmount cleanup: `cancelStream()`.
- `AiCopilotDrawer`: dùng store SSE mới (`messages`, `isThinking`, `thinkingStep`, `cancelStream`, `aiDisabledMessage`, `startNewConversation`, mở `AiDocumentPreviewDrawer` khi bấm `[S1]`).

- [ ] **Step 1:** Cập nhật/bổ sung failing tests trong `AiAssistantPage.test.tsx` (seedContext prefill + banner + clear state, lọc active boards, 0-board reset, mobile sidebar toggle, `503` banner + `Try again`, `[S1]` preview & missing source toast, phím Enter/Stop) và `AiCopilotDrawer.test.tsx`.
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Implement `AiAssistantPage.tsx` và `AiCopilotDrawer.tsx`.
- [ ] **Step 4:** Chạy test + `eslint` xác nhận PASS, commit `feat(ai): rebuild AiAssistantPage with sidebar, seedContext handoff, and live SSE drawer`.

---

### Task 5: Remove `Not ready` / `not implemented` navigation labels & full quality gates

**Files:**
- Modify: `src/components/navigation/Sidebar.tsx`
- Modify: `src/components/landing/LandingFooter.tsx`
- Modify: `src/components/navigation/__tests__/Navigation.test.tsx`
- Modify: `src/components/landing/__tests__/LandingNavigation.test.tsx`

- [ ] **Step 1:** Cập nhật tests trong `Navigation.test.tsx` và `LandingNavigation.test.tsx` kỳ vọng link `AI Assistant` không còn `Not ready` / `not implemented`.
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Gỡ `aria-label="AI Assistant (not implemented yet)"` & badge `Not ready` ở `Sidebar.tsx` (thêm active highlight), đổi `AI Assistant · not implemented` → `AI Assistant` ở `LandingFooter.tsx`.
- [ ] **Step 4:** Chạy đủ 4 quality gates + kiểm tra sạch `VITE_AI_SERVICE_KEY`:
  ```sh
  npm run typecheck
  npm run lint
  npm test -- --run --pool=forks
  npm run build
  ```
- [ ] **Step 5:** Commit `feat(ai): enable AI Assistant navigation entry points and remove not-ready labels`, review diff `git diff staging...HEAD`, rồi báo cáo kết quả cho user trước khi push/PR.
