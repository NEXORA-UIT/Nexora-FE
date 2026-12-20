# `NEXORA-UIT/Nexora-FE#13` — Knowledge Base Two-Column Redesign & Live API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tái cấu trúc `KnowledgeBasePage` thành layout 2 cột (7/5), gỡ bỏ toàn bộ mock/`localStorage`/fake Blob/`kbClient`, và nối đủ 9 endpoint Express `/api/v1` thật (gồm SSE `/rag/query`, `/rag/history`, download UTF-8, retry `FAILED`, delete xác nhận theo quyền `OWNER`/`PM`, `DocumentUploadModal`, `DocumentPreviewDrawer`).

**Architecture:** Dùng `apiClient` (`/api/v1`, có auth + refresh token) cho 8 REST endpoint và `fetch` SSE (`AbortController` + retry `401` pre-flight đúng 1 lần) cho `POST /boards/:boardId/rag/query`. Cô lập toàn bộ state trong `useKnowledgeBaseStore` theo `activeBoardId`, `requestSeq`, `AbortController`, và reset theo `subscribeAuthSessionChange`.

**Tech Stack:** React 18, TypeScript, Zustand, Tailwind CSS, Lucide Icons, Radix Dialog, Axios (`apiClient`), Fetch ReadableStream SSE, Vitest + Testing Library.

**Spec:** [2026-12-20-fe-issue-13-kb-redesign-design.md](../specs/2026-12-20-fe-issue-13-kb-redesign-design.md)

## Global Constraints
- Không thêm dependency mới (`package.json` / `package-lock.json` giữ nguyên).
- Copy giao diện, thông báo lỗi và mã nguồn dùng **100% tiếng Anh**.
- Xóa sạch `kbClient`, `VITE_AI_SERVICE_KEY`, `memoryStore`, `localStorage` simulator, fake seed và fake Blob download.
- Không dùng `dangerouslySetInnerHTML`; luôn `URL.revokeObjectURL` khi dọn Blob URL.
- Không dùng `any` trong các file Knowledge Base đã chạm (sửa sạch lỗi ESLint baseline của KB).
- Đảm bảo quality gates: `npm run typecheck`, `npm run lint` (0 errors trên file KB), `npm test -- --run --pool=forks`, `npm run build`.

## Review Focus
1. **Upload trả HTTP `201` nhưng `status === "FAILED"`** (do AI ingestion lỗi ở BE): phải hiển thị badge `FAILED` + `errorMessage` đã redact, **không** toast thành công giả hay tự đóng modal im lặng.
2. **UTF-8 `Content-Disposition`** (`filename*=UTF-8''B%C3%A1o%20c%C3%A1o%20ti%E1%BA%BFng%20Vi%E1%BB%87t.pdf`): phải decode tên tiếng Việt chính xác, không ném exception khi chuỗi percent-encoded lỗi.
3. **SSE chunk bị cắt giữa chừng** (`data: {"del` / `ta":"hi"}\n\n` hoặc CRLF `\r\n\r\n`): parser phải buffer chính xác tới ranh giới frame đầy đủ trước khi parse.
4. **Đổi Board hoặc logout khi SSE đang stream / fetch cũ đang chờ**: phải abort `AbortController` ngay, bỏ qua response cũ (`requestSeq`/`boardId` mismatch) và không rò dữ liệu sang Board/tài khoản mới.
5. **Bấm citation trỏ tới tài liệu đã bị xóa hoặc user bị `403` / AI tắt `503 AI_SERVICE_DISABLED`**: không crash, hiện thông báo tiếng Anh rõ ràng; banner bảo trì AI **không** chặn xem/tải/quản lý tài liệu.

---

### Task 1: Types, API client (8 REST + SSE `/rag/query`), and UTF-8 download helper

**Files:**
- Modify: `src/types/knowledge-base.ts`
- Modify: `src/apis/knowledge-base.api.ts`
- Modify: `src/apis/__tests__/knowledge-base.api.test.ts`

**Interfaces:**
- Produces in `src/types/knowledge-base.ts`:
  - `KnowledgeDocument` (thêm `uploaderName?: string | null`, `mimeType?: string`, `checksum?: string`, `processingGeneration?: string | null`, `errorMessage?: string | null`)
  - `RAGCitation` (`chunkId`, `documentId`, `fileName`, `pageNumber: number | null`, `startOffset?: number | null`, `endOffset?: number | null`, `snippet: string | null`)
  - `RagHistoryEntry`, `RagStreamCallbacks`, `AiAssistantSeedContext`
- Produces in `src/apis/knowledge-base.api.ts`:
  - `parseContentDispositionFileName(header: string | undefined, fallbackName: string): string`
  - `parseSseFrames(buffer: string): { frames: Array<{ event: string; data: string }>; rest: string }`
  - `knowledgeBaseApi.{ listDocuments, uploadDocument, downloadDocument, retryDocument, deleteDocument, streamRagQuery, listRagHistory, deleteRagHistoryEntry, clearRagHistory }`
  - `streamRagQuery` retry `401` pre-flight **đúng 1 lần** qua `apiClient.get("/auth/me")`, kiểm tra `getAuthSessionGeneration()` và `AbortSignal.aborted` trước/sau khi refresh để không lặp hoặc gửi token của phiên mới vào request phiên cũ.

- [ ] **Step 1:** Viết failing tests trong `src/apis/__tests__/knowledge-base.api.test.ts` phủ đủ 9 endpoint `/api/v1`, `parseContentDispositionFileName` UTF-8 + malformed escape, `parseSseFrames` cắt giữa chunk & CRLF, `streamRagQuery` retry `401` pre-flight đúng 1 lần, và ném `ApiError` cho `403` / `503 AI_SERVICE_DISABLED`.
- [ ] **Step 2:** Chạy `npm test -- --run --pool=forks src/apis/__tests__/knowledge-base.api.test.ts` xác nhận fail.
- [ ] **Step 3:** Cập nhật `src/types/knowledge-base.ts` và viết lại `src/apis/knowledge-base.api.ts` sạch `any`, gỡ `kbClient`/`localStorage`/mock seeds.
- [ ] **Step 4:** Chạy `npm test -- --run --pool=forks src/apis/__tests__/knowledge-base.api.test.ts` và `npx eslint src/apis/knowledge-base.api.ts src/types/knowledge-base.ts` xác nhận PASS.
- [ ] **Step 5:** Commit `feat(kb): wire live Express /api/v1 REST and SSE client, remove mock simulator`.

---

### Task 2: Zustand store (`useKnowledgeBaseStore`) with abort, session reset, retry, and history

**Files:**
- Modify: `src/stores/knowledge-base.store.ts`
- Modify: `src/stores/__tests__/knowledge-base.store.test.ts`

**Interfaces:**
- Consumes: `knowledgeBaseApi` (Task 1), `subscribeAuthSessionChange` (`@/utils/auth-session-generation`), `ApiError` (`@/apis/client`).
- Produces: `useKnowledgeBaseStore` với:
  - `documents`, `isLoading`, `isUploading`, `uploadProgress`, `retryingIds`, `deletingIds`
  - `ragAnswer`, `ragStreamingText`, `ragStreamingCitations`, `isQuerying`, `aiDisabledMessage`
  - `ragHistory`, `isHistoryLoading`, `historyError`
  - `activeBoardId`, `searchQuery`, `selectedFilterStatus`, `errorMessage`, `accessDenied`
  - Actions: `setActiveBoard`, `loadDocuments`, `uploadDocument`, `retryDocument`, `deleteDocument`, `queryRAG`, `cancelRAGQuery`, `selectHistoryEntry`, `loadHistory`, `deleteHistoryEntry`, `clearHistory`, `clearRAGAnswer`, `setSearchQuery`, `setStatusFilter`, `pollProcessingDocuments`, `stopPolling`, `resetStore`.

- [ ] **Step 1:** Viết failing tests trong `src/stores/__tests__/knowledge-base.store.test.ts` cho: upload `201 READY` vs `201 FAILED` (giữ `errorMessage`), `retryDocument`, `deleteDocument`, `queryRAG` SSE stream → `done` → refresh history, abort stream & cô lập state khi đổi Board, `503 AI_SERVICE_DISABLED`, `403` `accessDenied`, `resetStore` khi đổi phiên auth.
- [ ] **Step 2:** Chạy `npm test -- --run --pool=forks src/stores/__tests__/knowledge-base.store.test.ts` xác nhận fail.
- [ ] **Step 3:** Triển khai `src/stores/knowledge-base.store.ts` không `any`, quản lý `documentsRequestSeq`, `historyRequestSeq`, `ragAbortController`, `activePollingTimer`, và `subscribeAuthSessionChange`.
- [ ] **Step 4:** Chạy `npm test -- --run --pool=forks src/stores/__tests__/knowledge-base.store.test.ts` và `npx eslint src/stores/knowledge-base.store.ts` xác nhận PASS.
- [ ] **Step 5:** Commit `feat(kb): add board-isolated streaming, retry, history, and session reset to KB store`.

---

### Task 3: `DocumentUploadModal`, `DocumentPreviewDrawer`, and `RagHistoryList`

**Files:**
- Create: `src/components/knowledge-base/DocumentUploadModal.tsx`
- Create: `src/components/knowledge-base/DocumentPreviewDrawer.tsx`
- Create: `src/components/knowledge-base/RagHistoryList.tsx`
- Modify: `src/components/knowledge-base/DocumentDropzone.tsx` (gỡ `any`)
- Modify: `src/components/knowledge-base/index.ts`
- Test: `src/components/knowledge-base/__tests__/DocumentUploadModal.test.tsx`
- Test: `src/components/knowledge-base/__tests__/DocumentPreviewDrawer.test.tsx`
- Test: `src/components/knowledge-base/__tests__/RagHistoryList.test.tsx`

**Interfaces:**
- `DocumentUploadModalProps`: `{ open: boolean; onOpenChange: (open: boolean) => void; onUpload: (file: File) => Promise<KnowledgeDocument>; onRetry?: (doc: KnowledgeDocument) => Promise<KnowledgeDocument>; isUploading: boolean; isRetrying?: boolean; uploadProgress: number }`
  - Khi BE trả `201` với `status === "FAILED"`, **giữ modal mở**, hiện banner đỏ kèm `errorMessage` và nút **`Retry Ingestion`** ngay trong modal (đồng thời bảng tài liệu bên ngoài vẫn cập nhật dòng `FAILED`).
- `DocumentPreviewDrawerProps`: `{ document: KnowledgeDocument | null; initialPage?: number | null; canManage: boolean; isRetrying?: boolean; onClose: () => void; onDownload: (doc: KnowledgeDocument) => void; onRetry?: (doc: KnowledgeDocument) => void; onDelete?: (doc: KnowledgeDocument) => void }`
  - Cho phép mở Preview cả với tài liệu `FAILED`/`PROCESSING` (hiện banner trạng thái + `errorMessage` + nút Retry/Download gốc).
  - Preview `.txt`/`.md` cắt hiển thị tối đa **200 KB** (`MAX_TEXT_PREVIEW_BYTES = 200 * 1024`) kèm ghi chú truncated và nút Download full file.
- `RagHistoryListProps`: `{ entries: RagHistoryEntry[]; isLoading: boolean; error: string | null; onSelect: (entry: RagHistoryEntry) => void; onDelete: (entryId: string) => void; onClearAll: () => void; onRetryLoad?: () => void }`
  - `Clear all` xác nhận **inline** ngay trên header (`Clear all` → `Confirm clear` / `Cancel`); xóa từng mục thực hiện ngay kèm toast.

- [ ] **Step 1:** Viết failing component tests cho 3 component mới (bao gồm: modal giữ mở + hiện lỗi + nút `Retry Ingestion` khi `status === "FAILED"`, mở Preview cho `FAILED`/`PROCESSING`, PDF blob URL + `#page=N` + `revokeObjectURL` khi đóng/đổi doc, TXT/MD plain text không HTML injection + cắt 200 KB, DOCX metadata + download, `403` error state, `RagHistoryList` click/delete/inline `Clear all` confirm).
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Implement 3 component + gỡ `any` trong `DocumentDropzone.tsx` + export ở `index.ts`.
- [ ] **Step 4:** Chạy test 3 suite + `DocumentDropzone.test.tsx` + `eslint` các file đã đụng xác nhận PASS.
- [ ] **Step 5:** Commit `feat(kb): add DocumentUploadModal, DocumentPreviewDrawer, and RagHistoryList`.

---

### Task 4: Upgrade `DocumentTable`, `DocumentTableRow`, `CitationsList`, `SemanticAnswerCard`

**Files:**
- Modify: `src/components/knowledge-base/DocumentTable.tsx`
- Modify: `src/components/knowledge-base/DocumentTableRow.tsx`
- Modify: `src/components/knowledge-base/CitationsList.tsx`
- Modify: `src/components/knowledge-base/SemanticAnswerCard.tsx`
- Modify: `src/components/knowledge-base/__tests__/DocumentTableRow.test.tsx`
- Modify: `src/components/knowledge-base/__tests__/SemanticSearch.test.tsx`

**Interfaces:**
- `DocumentTableProps`: nhận `documents`, `searchQuery`, `statusFilter`, `onSearchChange`, `onStatusFilterChange`, `canManage`, `retryingIds`, `onPreview`, `onDownload`, `onRetry`, `onDeleteDoc`, `isLoading`, `errorMessage`, `accessDenied`.
- `DocumentTableRowProps`: thêm `canManage`, `isRetrying`, `onPreview`, `onRetry`; hiển thị `errorMessage` dưới badge `FAILED` và `uploaderName ?? "Team member"`.
- `CitationsListProps`: thêm `onSelectCitation?: (citation: RAGCitation) => void`.
- `SemanticAnswerCardProps`: nhận thêm `streamingText?: string`, `streamingCitations?: RAGCitation[]`, `isStreaming?: boolean`, `onSelectCitation?: (citation: RAGCitation) => void`, `onContinueInChat?: (context: { question: string; citations: RAGCitation[] }) => void`.

- [ ] **Step 1:** Cập nhật/bổ sung failing tests cho `DocumentTableRow` (ẩn Retry/Delete với `MEMBER`, hiện `errorMessage`, gọi Preview/Download thật), `CitationsList` (click), `SemanticAnswerCard` (streaming text, refused state, continue in chat truyền `question` + `citations`).
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Cập nhật 4 component, xóa hoàn toàn fake Blob download và `any` trong `DocumentTable.tsx`.
- [ ] **Step 4:** Chạy test + `eslint` các file đã đụng xác nhận PASS.
- [ ] **Step 5:** Commit `feat(kb): add RBAC actions, real download, streaming card, and clickable citations`.

---

### Task 5: Two-column `KnowledgeBasePage`, full verification & PR readiness

**Files:**
- Modify: `src/pages/knowledge/KnowledgeBasePage.tsx`
- Modify: `src/pages/knowledge/__tests__/KnowledgeBasePage.test.tsx`

**Details:**
- Xác định `canManageDocuments` từ `boardApi.getBoardMembers(boardId)` + `workspaceApi.listWorkspaceMembers(workspaceId)` (`role === "OWNER"` trên workspace hoặc `role === "PM"` trên board).
- Header gọn + Board selector + metrics + nút **`Upload Document`** (chỉ hiện khi `canManageDocuments`) + Tabs (`Project Documents & RAG` / `Playbook & Guides` gắn nhãn rõ `Static guides`).
- Layout 2 cột desktop (`lg:grid-cols-12`): trái `lg:col-span-7` (`DocumentTable` với bộ lọc Zustand), phải `lg:col-span-5` (banner `503 AI_SERVICE_DISABLED` nếu có, `SemanticSearchBox`, `SemanticAnswerCard`, `RagHistoryList`).
- Mở `DocumentPreviewDrawer` khi bấm Preview hoặc Citation (nếu `documentId` không còn trong `documents`, hiện toast `"Source document is no longer available."`).
- `Continue in AI Assistant` điều hướng `${ROUTES.AI_ASSISTANT}?boardId=${encodeURIComponent(boardId)}` kèm `state: { seedContext: { boardId, question, citations } }`.
- Gắn `stopPolling` + `cancelRAGQuery` trong cleanup `useEffect` unmount.

- [ ] **Step 1:** Cập nhật/viết tests trong `src/pages/knowledge/__tests__/KnowledgeBasePage.test.tsx` phủ: layout 2 cột `lg:grid-cols-12`, RBAC `OWNER`/`PM` vs `MEMBER`, banner `503 AI_SERVICE_DISABLED` không chặn tài liệu, click citation mở Preview Drawer đúng trang, citation mất nguồn hiện toast, `Continue in AI Assistant` truyền đúng `location.state.seedContext`, tab `Playbook & Guides` gắn nhãn static guides.
- [ ] **Step 2:** Chạy test xác nhận fail.
- [ ] **Step 3:** Implement `src/pages/knowledge/KnowledgeBasePage.tsx`.
- [ ] **Step 4:** Chạy đủ 4 quality gates:
  ```sh
  npm run typecheck
  npm run lint
  npm test -- --run --pool=forks
  npm run build
  ```
- [ ] **Step 5:** Review diff (`git diff staging...HEAD`), đảm bảo 0 `kbClient`/`localStorage` simulator/fake Blob/`any` trong phạm vi KB, commit `feat(kb): redesign KnowledgeBasePage into two-column live RAG workspace`, rồi báo cáo kết quả và xin ý kiến push/PR.
