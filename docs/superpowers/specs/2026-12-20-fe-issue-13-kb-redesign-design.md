# Spec Thiết kế — `NEXORA-UIT/Nexora-FE#13` (`[WS-2]` Knowledge Base hai cột và nối API thật)

- **Ngày:** `2026-12-20`
- **Repository:** `NEXORA-UIT/Nexora-FE`
- **Nhánh:** `feat/ws2-fe-kb-redesign` (tách từ `staging` `389a522`)
- **Phụ thuộc đã hoàn tất:**
  - `NEXORA-UIT/ai#8` (merged `staging`)
  - `NEXORA-UIT/be#10` (merged `staging` qua `PR #15` `7a727da`)
- **Mục tiêu:** Chuyển toàn bộ Knowledge Base trên Frontend sang **layout hai cột (7/5)**, gỡ sạch `kbClient` (`/ai-service`), `VITE_AI_SERVICE_KEY`, `localStorage` simulator và fake Blob download, nối **9 endpoint Express `/api/v1` thật** (gồm SSE `/rag/query`, `/rag/history`, download binary UTF-8, retry `FAILED`, delete xác nhận theo quyền `OWNER`/`PM`).

---

## 1. Các quyết định đã chốt qua `/brainstorming` + `/grill-me`

1. **`DocumentPreviewDrawer` (từ `/download` binary thật):**
   - Backend `staging` (`7a727da`) hiện cung cấp `GET /api/v1/documents/:documentId/download` (chưa có endpoint public `GET /api/v1/documents/:id/chunks`).
   - Xem trước trực tiếp từ binary `/download` qua `Blob` URL (bắt buộc `URL.revokeObjectURL` khi đóng drawer/đổi file/unmount):
     - `.pdf`: render `iframe`/`object` hỗ trợ nhảy trang `#page=N` khi bấm từ citation.
     - `.txt` / `.md`: đọc UTF-8 text (`await blob.text()`) và render an toàn dạng `<pre>` / plain text (không dùng `dangerouslySetInnerHTML`).
     - `.docx`: hiển thị metadata chi tiết + trạng thái/lỗi ingest (nếu `FAILED`) + nút Download gốc.
2. **RAG History & Chuyển ngữ cảnh sang AI Assistant:**
   - Hiển thị **`RagHistoryList`** ngay bên dưới `SemanticAnswerCard` trong cột phải 5 cột (từ `GET /boards/:boardId/rag/history`), cho phép bấm nạp lại câu hỏi/trả lời/citations cũ, xóa từng mục hoặc **Clear all**.
   - Nút **`Continue in AI Assistant`** điều hướng tới `/ai-assistant?boardId=<encoded>` kèm `location.state = { seedContext: { boardId, question, citations } }` để `FE#15` tiếp nhận sạch không làm dài URL.
3. **Upload Modal & Tab `Playbook & Guides`:**
   - Thay `DocumentDropzone` inline trên trang bằng nút **`Upload Document`** (chỉ hiện cho `OWNER`/`PM`) mở **`DocumentUploadModal`** (tái sử dụng `DocumentDropzone`: `.pdf`, `.docx`, `.txt`, `.md`, tối đa `15MB`, single file).
   - Giữ tab **`Playbook & Guides`** hiện có như tài liệu hướng dẫn tĩnh, đổi nhãn/copy rõ là *Static guides* và tách biệt hoàn toàn khỏi `DocumentTable`/RAG.
4. **Đổi Board, Hủy stream & Phân quyền:**
   - Đổi Board hoặc unmount lập tức **abort** stream SSE RAG đang chạy, hủy các request cũ bằng `requestId`/`boardId` guard, và xóa ngay kết quả/lịch sử/lỗi của Board cũ.
   - Reset toàn bộ store khi đăng xuất hoặc đổi phiên đăng nhập (`subscribeAuthSessionChange` từ `@/utils/auth-session-generation`).
   - Quyền quản lý tài liệu (`canManageDocuments`): `true` nếu người dùng hiện tại có `WorkspaceMembership.role === "OWNER"` hoặc `BoardMembership.role === "PM"` trên Board đang chọn. Nếu API vẫn trả `403`, hiển thị thông báo rõ quyền bằng tiếng Anh và không giả thành công.

---

## 2. Hợp đồng Backend (`NEXORA-UIT/be@7a727da`)

| Chức năng | Endpoint | Lưu ý contract |
| --- | --- | --- |
| Danh sách tài liệu | `GET /api/v1/boards/:boardId/documents` | `{ success: true, data: KnowledgeDocumentDto[] }`, đã lọc `deletedAt: null` |
| Upload đồng bộ | `POST /api/v1/boards/:boardId/documents` | `multipart/form-data` field `file` (≤ 15MB); trả **`201`** với `status: "READY"` **hoặc** `status: "FAILED"` kèm `errorMessage` (không giả thành công khi `FAILED`) |
| Tải binary gốc | `GET /api/v1/documents/:documentId/download` | Binary gốc + header `Content-Disposition` UTF-8 (`filename*` / `filename`) |
| Retry ingest | `POST /api/v1/documents/:documentId/retry` | Tạo `processingGeneration` mới, trả `KnowledgeDocumentDto` (`READY` / `FAILED`) |
| Xóa tài liệu | `DELETE /api/v1/documents/:documentId` | `{ success: true, data: { id, deleted: true } }`, chỉ `OWNER`/`PM` |
| Hỏi RAG (SSE) | `POST /api/v1/boards/:boardId/rag/query` | Body `{ question, topK?, candidateK? }`; lỗi pre-flight trả HTTP JSON (`401`, `403`, `404`, **`503 AI_SERVICE_DISABLED`**); SSE phát `answer.delta` (`{ delta }`), `citation`, `done` (`{ refused, historyEntryId, citations }`), `error` (`{ code, message }`) |
| Lịch sử RAG | `GET /api/v1/boards/:boardId/rag/history` | `{ success: true, data: RagHistoryEntryDto[] }` (tối đa 50 mục mới nhất) |
| Xóa 1 mục lịch sử | `DELETE /api/v1/boards/:boardId/rag/history/:entryId` | `{ success: true, data: { id, deleted: true } }` |
| Xóa hết lịch sử | `DELETE /api/v1/boards/:boardId/rag/history` | `{ success: true, data: { cleared: true } }` |

---

## 3. Thiết kế kiến trúc Frontend

### 3.1. Types (`src/types/knowledge-base.ts`)
- Cập nhật `KnowledgeDocument` khớp `KnowledgeDocumentDto` camelCase:
  - Bổ sung `uploaderName?: string | null`, `mimeType?: string`, `checksum?: string`, `processingGeneration?: string | null`, `errorMessage?: string | null`.
- Cập nhật `RAGCitation` khớp `RagCitationDto`:
  - `chunkId`, `documentId`, `fileName`, `pageNumber: number | null`, `startOffset?: number | null`, `endOffset?: number | null`, `snippet: string | null`.
- Bổ sung `RagHistoryEntry`, `RagStreamCallbacks`, `AiAssistantSeedContext`:
  ```ts
  export interface AiAssistantSeedContext {
    boardId: string;
    question: string;
    citations: RAGCitation[];
  }
  ```

### 3.2. API & SSE Client (`src/apis/knowledge-base.api.ts`)
- **Xóa sạch:** `kbClient`, `AI_BASE_URL`, `VITE_AI_SERVICE_KEY`, `memoryStore`, `localStorage` simulator, `getInitialSeedDocuments`, mock upload timer, fake Blob download.
- Dùng `apiClient` (base `/api/v1`, tự đính Bearer token & refresh token khi `401`) cho toàn bộ 8 REST endpoint:
  - `parseContentDispositionFileName(header, fallbackName)`: ưu tiên RFC 5987 `filename*=UTF-8''...` (decodeURIComponent an toàn), fallback `filename="..."`.
  - `downloadDocument(documentId, fallbackName)`: `responseType: "blob"`, trả `{ blob, fileName, mimeType }`.
- Hàm `streamRagQuery(boardId, payload, callbacks, options)`:
  - Dùng `fetch(`${API_BASE_URL}/boards/${encodeURIComponent(boardId)}/rag/query`, { method: "POST", headers: { Authorization: Bearer ..., "Content-Type": "application/json", Accept: "text/event-stream" }, body, signal })`.
  - Nếu trả `401` (token hết hạn trước khi mở stream): kích hoạt refresh qua `apiClient.get("/auth/me")` (hoặc helper refresh dùng chung) rồi thử mở stream lại **đúng 1 lần**.
  - Nếu trả non-OK JSON (`403`, `404`, `503 AI_SERVICE_DISABLED`, ...): parse `error.code` & `error.message` thành `ApiError` ném ra để store/UI hiển thị chính xác (đặc biệt banner bảo trì khi `code === "AI_SERVICE_DISABLED"`).
  - Parser SSE thuần (`parseSseFrames` xử lý chunk cắt giữa ranh giới `\n\n` và `\r\n`), hỗ trợ đủ 4 event:
    - `answer.delta` → gọi `onDelta(data.delta)`
    - `citation` → gọi `onCitation(citation)`
    - `done` → gọi `onDone({ refused, historyEntryId, citations })`
    - `error` → gọi `onError({ code, message })`
  - Không để lộ API key hay token; bỏ qua non-JSON lỗi an toàn.

### 3.3. Store (`src/stores/knowledge-base.store.ts`)
- Bỏ `any` toàn bộ (sửa sạch lỗi ESLint baseline trong file này).
- State quản lý tập trung:
  - `documents`, `isLoading`, `isUploading`, `uploadProgress`, `retryingIds: string[]`, `deletingIds: string[]`
  - `ragAnswer`, `ragStreamingText`, `ragStreamingCitations`, `isQuerying`, `aiDisabledMessage`
  - `ragHistory`, `isHistoryLoading`, `historyError`
  - `activeBoardId`, `searchQuery`, `selectedFilterStatus`, `errorMessage`, `accessDenied`
- Bảo vệ race condition:
  - `documentsRequestSeq`, `historyRequestSeq`, `ragAbortController`, `activePollingTimer`.
  - `setActiveBoard(boardId)`: hủy `ragAbortController`, dừng polling, tăng seq, xóa sạch `documents`, `ragAnswer`, `ragStreamingText`, `ragHistory`, `errorMessage`, `accessDenied`, `aiDisabledMessage` của Board cũ, sau đó load song song `loadDocuments(boardId)` và `loadHistory(boardId)`.
  - Đăng ký `subscribeAuthSessionChange` để reset store khi logout/đổi tài khoản.
- Hành vi upload `201`:
  - Luôn prepend document trả về vào `documents`.
  - Nếu `doc.status === "FAILED"`, set `errorMessage = doc.errorMessage || "Document ingestion failed."` để UI cảnh báo rõ (không báo toast thành công!).
  - Chỉ bật polling 2s nếu còn tài liệu `PENDING`/`PROCESSING`, tự dừng khi không còn tài liệu đang xử lý hoặc khi đổi Board/unmount.
- Hành vi `retryDocument(documentId)`:
  - Đánh dấu `retryingIds`, gọi `POST /documents/:id/retry`, cập nhật document trả về trong danh sách; nếu `status === "FAILED"` thì hiển thị rõ `errorMessage`.
- Hành vi `queryRAG(boardId, question)`:
  - Hủy stream cũ (nếu có), mở `AbortController` mới.
  - Cập nhật `ragStreamingText` / `ragStreamingCitations` khi stream; khi `done`, chốt `ragAnswer` và refresh `loadHistory(boardId)`.
  - Khi `503 AI_SERVICE_DISABLED`: set `aiDisabledMessage` để hiện banner bảo trì rõ ràng bằng tiếng Anh.
  - Khi `AbortError`: không hiện toast lỗi giả.

### 3.4. Giao diện & Component (`src/pages/knowledge/`, `src/components/knowledge-base/`)
- **Copy tiếng Anh 100%**, giữ phong cách Tailwind/Lucide hiện đại nhất quán với Nexora.
- **`KnowledgeBasePage.tsx`:**
  - Header gọn với Board Selector + metrics (`Total`, `Ready`, `Failed`, `Chunks`) + nút **`Upload Document`** (chỉ hiện khi `canManageDocuments`) + Tabs (`Project Documents & RAG` / `Playbook & Guides` gắn nhãn rõ *Static guides*).
  - Layout **2 cột** trên desktop (`grid grid-cols-1 gap-6 lg:grid-cols-12`):
    - **Trái (`lg:col-span-7`):** Search + Status filter nối trực tiếp với **Zustand** (`searchQuery`, `selectedFilterStatus`) + `DocumentTable` (hiển thị loading skeleton, empty state, banner `403` nếu không có quyền đọc Board, lỗi ingest `errorMessage` dưới badge `FAILED`).
    - **Phải (`lg:col-span-5`):**
      - Banner cảnh báo nếu `aiDisabledMessage` (`503 AI_SERVICE_DISABLED`).
      - `SemanticSearchBox` + `SemanticAnswerCard` (hỗ trợ text đang stream, badge `Refused` khi không có nguồn, `CitationsList` có thể click, nút **`Continue in AI Assistant`**).
      - **`RagHistoryList`** (mục mới, gọn, cuộn độc lập nếu dài): click để xem lại, nút xóa từng mục, nút **Clear all** (xác nhận nhẹ).
- **`DocumentUploadModal.tsx` (mới):**
  - Radix Dialog, chứa `DocumentDropzone` (PDF/DOCX/TXT/MD ≤ 15MB, single file).
  - Tự đóng + toast success khi `READY`; giữ mở hoặc hiển thị lỗi rõ ràng kèm `errorMessage` khi `FAILED` hoặc API lỗi (`403`/`413`/network).
- **`DocumentPreviewDrawer.tsx` (mới):**
  - Slide-over drawer phải, mở từ nút **Preview** trên `DocumentTableRow` hoặc khi bấm **Citation** (tự động truyền `initialPage?: number | null`).
  - Gọi `knowledgeBaseApi.downloadDocument(doc.id, doc.fileName)`:
    - `.pdf`: tạo `blobUrl`, render `<iframe src={`${blobUrl}${initialPage ? `#page=${initialPage}` : ""}`} />`.
    - `.txt` / `.md`: đọc UTF-8 `await blob.text()`, render `<pre className="whitespace-pre-wrap break-words ...">` (an toàn XSS).
    - `.docx`: hiển thị metadata (`fileName`, `fileExtension`, `fileSize`, `uploaderName`, `chunkCount`, `status`, `errorMessage`) + nút Download gốc.
  - Hiển thị nút hành động nhanh theo quyền: **Download**, **Retry** (chỉ `FAILED` & `OWNER`/`PM`), **Delete** (`OWNER`/`PM`).
  - Dọn `URL.revokeObjectURL(blobUrl)` trong cleanup của `useEffect`.
- **`DocumentTable.tsx` & `DocumentTableRow.tsx`:**
  - Chuyển sang dùng `searchQuery`/`selectedFilterStatus` từ props/Zustand (bỏ state nội bộ trùng lặp & bỏ `any`).
  - Tải file thật qua `knowledgeBaseApi.downloadDocument` (tạo `<a download={fileName}>`, click, revoke URL; báo lỗi rõ nếu `403`/`404`/mạng).
  - Bổ sung nút **Preview** (mọi role có quyền đọc) và **Retry** (chỉ `FAILED` & `OWNER`/`PM`), ẩn **Delete** đối với `MEMBER`.
- **`CitationsList.tsx`:**
  - Chuyển item citation thành button có thể bấm (`onSelectCitation?: (citation: RAGCitation) => void`), hiển thị rõ `fileName`, `Page N` (nếu có), `snippet`.
  - Nếu `documentId` không còn trong danh sách tài liệu của Board (ví dụ đã xóa), báo toast/thông báo rõ nguồn không còn khả dụng.
- **Sửa ESLint baseline:** Xử lý sạch các lỗi `@typescript-eslint/no-explicit-any` trong `knowledge-base.api.ts`, `DocumentDropzone.tsx`, `DocumentTable.tsx`, `knowledge-base.store.ts` *(và bỏ qua các lỗi ngoài phạm vi KB nếu còn)*.

---

## 4. Ranh giới quyền & Xử lý lỗi
- `OWNER` / `PM`: Xem, Preview, Download, Hỏi RAG, Quản lý lịch sử RAG của mình, **Upload**, **Retry `FAILED`**, **Delete**.
- `MEMBER`: Xem, Preview, Download, Hỏi RAG, Quản lý lịch sử RAG của mình. Ẩn nút Upload/Retry/Delete; nếu gọi API trái phép vẫn bắt `403` hiển thị lỗi tiếng Anh rõ ràng.
- Khi tài liệu `FAILED`: hiển thị rõ badge `FAILED` + `errorMessage` đã được BE redact secret; cho phép `OWNER`/`PM` nhấn **Retry**.
- Khi `503 AI_SERVICE_DISABLED`: vô hiệu hóa/cảnh báo khu vực Ask RAG bằng banner bảo trì, nhưng **không** chặn xem/tải/quản lý tài liệu.
- Xóa **hoàn toàn** mọi fallback giả thành công (`localStorage`, mock seeds, fake Blob).

---

## 5. Chiến lược kiểm thử & Quality Gates
1. **API tests (`src/apis/__tests__/knowledge-base.api.test.ts`):**
   - Đủ 9 endpoint `/api/v1`, kiểm tra header Bearer, `parseContentDispositionFileName` với UTF-8 `filename*=` tiếng Việt, `downloadDocument` blob thật, parser SSE chia nhỏ chunk bất kỳ (`answer.delta`, `citation`, `done`, `error`), refresh `401` pre-flight, và ném đúng `ApiError` cho `403` / `503 AI_SERVICE_DISABLED`.
2. **Store tests (`src/stores/__tests__/knowledge-base.store.test.ts`):**
   - Upload `201 READY` vs `201 FAILED` (giữ `errorMessage`), abort SSE & cách ly state khi đổi Board, reset khi đổi phiên auth, retry/delete, history load/delete/clear, `503 AI_SERVICE_DISABLED`.
3. **Component & Page tests:**
   - `DocumentUploadModal` (validate format/size, hiển thị `FAILED`, RBAC).
   - `DocumentPreviewDrawer` (PDF blob URL + `#page=N`, TXT/MD text render, DOCX metadata, `revokeObjectURL` khi đóng/đổi doc, `403`).
   - `DocumentTableRow` & `DocumentTable` (lọc Zustand, ẩn Upload/Retry/Delete với `MEMBER`, download thật, không còn fake Blob).
   - `CitationsList` & `RagHistoryList` (click citation → Preview, click history → nạp lại, xóa/clear all).
   - `KnowledgeBasePage` (layout 2 cột `lg:grid-cols-12`, `Playbook & Guides` ghi nhãn static guides, `Continue in AI Assistant` truyền `location.state.seedContext`).
4. **Quality Gates bắt buộc:**
   ```sh
   npm run typecheck
   npm run lint
   npm test -- --run --pool=forks
   npm run build
   ```
   *(Kiểm thử live với BE thật khi tích hợp: upload, preview, download UTF-8, hỏi RAG SSE, và kiểm tra `403`/`503`.)*

---

## 6. Ngoài phạm vi `FE#13`
- Không sửa code Backend hay AI service (chỉ tiêu thụ contract `NEXORA-UIT/be@7a727da`).
- Không xây dựng giao diện đọc `seedContext` bên `AIAssistantPage` (thuộc `FE#15`, chỉ đảm bảo `FE#13` gửi đúng DTO qua `location.state` + `?boardId=`).
- Không gộp thay đổi của `PR #19` (`GitHubConfigModal`, `SystemAdminPage`, ...) vào nhánh này.
