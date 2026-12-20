# FE#16 HITL Proposal Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete Frontend Human-in-the-Loop (HITL) proposal review, edit, partial batch approval, idempotent decide, permission gating, error handling, and realtime sync flow for `NEXORA-UIT/Nexora-FE#16`.

**Architecture:** Isolate schema normalization, payload canonicalization, draft-to-BE conversion, and error mapping in pure helpers (`proposal-utils.ts`); manage idempotency keys (in-memory), double-click locks, cached board metadata/role (fail-closed), and proposal state transitions inside `useAiCopilotStore`; render 7 action types via `ProposalCardEditRow` + `ProposalReviewCard` inside `AiAssistantPage`, `AiCopilotDrawer`, and the right-side slide-over `BoardProposalsPanel`.

**Tech Stack:** React 18, TypeScript, Zustand, Axios (`apiClient`), Radix Dialog/UI primitives, Tailwind CSS, Lucide icons, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-20-fe-issue-16-hitl-review-design.md`

## Global Constraints

- Frontend-only (`NEXORA-UIT/Nexora-FE`, branch `feat/ws4-fe-hitl-review`); zero Backend modifications.
- UI copy, error messages, identifiers, code, and tests in English; PR descriptions/docs in Vietnamese.
- Zero `any`, zero `dangerouslySetInnerHTML`, zero unguarded `console.log`.
- Preserve BE original payload keys (`items` vs `cards`, `items` vs `tasks`, `dependsOnCardIds` vs `links`).
- Omit `editedPayload` on `APPROVE` when unchanged (all batch items selected and zero field edits).
- Store `Idempotency-Key` in-memory inside Zustand only (reset on `clearAuth` / `resetStore`).
- Fail-closed role check: disable/hide `Approve`, `Reject`, and `Edit` until `roleResolved === true`; keep read-only if lookup fails.
- Gates before completion: `npm run typecheck`, `npx eslint` (touched files), `npm test -- --run --pool=forks`, `npm run build`.

## Review Focus

- **Expired TTL while user is still viewing `PENDING` card:** `isExpiredLocally(expiresAt)` locks actions and renders `EXPIRED` even before hitting the API, and `410 PROPOSAL_EXPIRED` refreshes state.
- **Double-click / slow retry on flaky network:** `decidingProposalIds` blocks duplicate concurrent calls, and a network/5xx error preserves the exact same `Idempotency-Key` for `Retry` with matching `(decision, editedPayload)`.
- **Deselecting all items in a batch proposal:** `buildEditedPayload` returns `null`, `Approve` stays disabled, and user is prompted to keep at least 1 item or `Reject`.
- **Cross-board or session switch mid-`decideProposal`:** auth-session and `activeBoardId` guards discard stale responses so data never leaks across boards/users.
- **Self-triggered vs external `AI_PROPOSAL_UPDATED`:** suppress redundant toast for the proposal currently being submitted by this tab; refresh silently and show an info toast only for external transitions.

---

### Task 1: Types, API (`decideProposal`), and Pure Helpers (`proposal-utils.ts`)

**Files:**
- Modify: `src/types/ai.ts`
- Modify: `src/apis/ai.api.ts`
- Create: `src/components/ai-copilot/proposal-utils.ts`
- Test: `src/apis/__tests__/ai.api.test.ts`, `src/components/ai-copilot/__tests__/proposal-utils.test.ts`

**Interfaces:**
- Produces in `src/types/ai.ts`:
  - `AiActionType = "CREATE_CARD" | "CREATE_CARDS_BATCH" | "BREAKDOWN_CARD_TASKS" | "RESCHEDULE_CARD" | "REASSIGN_CARD" | "MOVE_CARD" | "LINK_DEPENDENCIES"`
  - `AiProposalFilterStatus = "ALL" | AiProposalStatus`
  - `AiProposalDecision = "APPROVE" | "REJECT"`
  - `DecideProposalRequest = { decision: AiProposalDecision; editedPayload?: Record<string, unknown> }`
  - `DecideProposalResponse = { proposal: AiProposalSummary; result: Record<string, unknown> | null; idempotentReplay: boolean }`
  - `AiProposalUpdatedEventPayload = { boardId: string; proposalId: string; status: AiProposalStatus }`
  - `ProposalActionError = { kind: string; message: string; status?: number; shouldRefresh: boolean; lockActions: boolean; disableAi: boolean; preserveIdempotencyKey: boolean }`
  - Extend `AiProposalSummary` with optional `decidedBy?: string | null`, `decidedAt?: string | null`, `editedPayload?: Record<string, unknown> | null`, `decisionResultJson?: Record<string, unknown> | null`, `idempotencyKey?: string | null`, `reason?: string | null`, `assignmentWarning?: string | null`.
- Produces in `src/apis/ai.api.ts`:
  - `aiApi.listProposals(boardId: string, status?: AiProposalStatus): Promise<AiProposalSummary[]>` (omit `params` when `status` is undefined)
  - `aiApi.decideProposal(boardId: string, proposalId: string, payload: DecideProposalRequest, idempotencyKey: string): Promise<DecideProposalResponse>` (sends `headers: { "Idempotency-Key": idempotencyKey }`)
- Produces in `src/components/ai-copilot/proposal-utils.ts`:
  - `generateIdempotencyKey(): string`
  - `extractProposalMeta(proposal: AiProposalSummary): { reason: string | null; assignmentWarning: string | null; isExpired: boolean }`
  - `buildInitialDraft(actionType: string, payloadJson?: Record<string, unknown>): ProposalDraft`
  - `buildEditedPayload(draft: ProposalDraft): { payload: Record<string, unknown> | null; isDirty: boolean; selectedCount: number; totalCount: number }`
  - `canonicalizeDecisionSignature(decision: AiProposalDecision, editedPayload?: Record<string, unknown>): string`
  - `formatDecisionResult(actionType: string, result?: Record<string, unknown> | null): { summary: string; primaryCardId: string | null }`
  - `mapProposalError(err: unknown): ProposalActionError`
  - `formatActionTypeLabel(actionType: string): string`

- [ ] **Step 1:** Write failing tests in `src/apis/__tests__/ai.api.test.ts` (assert `decideProposal` header `Idempotency-Key`, body without empty `editedPayload`, `idempotentReplay`, and `listProposals` without `status` query) and `src/components/ai-copilot/__tests__/proposal-utils.test.ts` (all 7 action types including `items`/`cards`, `items`/`tasks`, `dependsOnCardIds`/`links`, empty batch → `payload: null`, unchanged draft → `isDirty: false`, key-sorted `canonicalizeDecisionSignature`, `extractProposalMeta`, expired TTL, `formatDecisionResult`, and all 8 error codes + network 5xx keeping `preserveIdempotencyKey: true`).
- [ ] **Step 2:** Run `npx vitest run --pool=forks src/apis/__tests__/ai.api.test.ts src/components/ai-copilot/__tests__/proposal-utils.test.ts` and confirm FAIL.
- [ ] **Step 3:** Implement updates in `src/types/ai.ts`, `src/apis/ai.api.ts`, and `src/components/ai-copilot/proposal-utils.ts`.
- [ ] **Step 4:** Re-run those 2 test files and confirm PASS + `npx eslint` 0 errors.
- [ ] **Step 5:** Commit `feat(ai): add HITL proposal types, decide API, and payload helpers`.

---

### Task 2: Store State, `Idempotency-Key` Lifecycle, Board Meta & Realtime Handler

**Files:**
- Modify: `src/stores/ai-copilot.store.ts`
- Test: `src/stores/__tests__/ai-copilot.store.test.ts`

**Interfaces:**
- Consumes: Task 1 types/API/helpers, `listApi.getBoardLists`, `boardApi.getBoardMembers`, `cardCoreApi.getBoardCards`, `useWorkspaceStore`, `useAuthStore`.
- Produces on `useAiCopilotStore`:
  - State: `allProposalsByBoard`, `isLoadingProposals`, `decidingProposalIds`, `proposalErrors`, `proposalReplays`, `idempotencyKeys`, `boardMetaByBoard`
  - Actions:
    - `loadBoardProposals(boardId: string, status?: AiProposalFilterStatus): Promise<void>`
    - `loadBoardProposalMeta(boardId: string, options?: { force?: boolean }): Promise<void>`
    - `decideProposal(boardId: string, proposalId: string, decision: AiProposalDecision, editedPayload?: Record<string, unknown>): Promise<{ ok: boolean; response?: DecideProposalResponse; error?: ProposalActionError }>`
    - `handleProposalUpdatedEvent(payload: AiProposalUpdatedEventPayload): { shouldNotify: boolean; message?: string }`
    - `clearProposalError(proposalId: string): void`

- [ ] **Step 1:** Write failing store tests covering:
  - Preserving `Idempotency-Key` on network/5xx error and rotating key when `decision` or `editedPayload` changes.
  - Blocking concurrent double-click via `decidingProposalIds`.
  - Replay response setting `proposalReplays[id] = true` and updating `pendingProposalCount` + `proposalsByConversation` + `allProposalsByBoard`.
  - `OCC_CONFLICT`, `DEPENDENCIES_UNSATISFIED`, `PROPOSAL_ALREADY_DECIDED`, `PROPOSAL_EXPIRED`, `FORBIDDEN`, `AI_SERVICE_DISABLED` behavior (`shouldRefresh` / `disableAi`).
  - `loadBoardProposalMeta` fail-closed when `getBoardMembers` rejects (`canDecide: false, roleResolved: false`).
  - `handleProposalUpdatedEvent` ignoring unrelated boards, refreshing active board, and suppressing toast when proposal is in `decidingProposalIds` or just decided locally.
  - Auth reset / board switch discarding in-flight decide responses cleanly.
- [ ] **Step 2:** Run `npx vitest run --pool=forks src/stores/__tests__/ai-copilot.store.test.ts` and confirm FAIL.
- [ ] **Step 3:** Implement store state and actions in `src/stores/ai-copilot.store.ts` (`resetStore` and `clearAuth` clear all new maps).
- [ ] **Step 4:** Re-run store tests + `npx eslint src/stores/ai-copilot.store.ts src/stores/__tests__/ai-copilot.store.test.ts` and confirm PASS.
- [ ] **Step 5:** Commit `feat(ai): add HITL proposal decide, idempotency, meta cache, and realtime store handlers`.

---

### Task 3: `ProposalCardEditRow` and `ProposalReviewCard`

**Files:**
- Create: `src/components/ai-copilot/ProposalCardEditRow.tsx`
- Create: `src/components/ai-copilot/ProposalReviewCard.tsx`
- Modify: `src/components/ai-copilot/index.ts`
- Test: `src/components/ai-copilot/__tests__/ProposalReviewCard.test.tsx`

**Interfaces:**
- Consumes: Task 1 helpers & types, `KanbanList[]`, `BoardMember[]`, `KanbanCard[]`.
- Produces:
  - `ProposalCardEditRow` props: `actionType`, `draftItem`, `lists`, `members`, `cardsById`, `isBatch`, `isEditing`, `canInteract`, `onToggleSelected`, `onChange`
  - `ProposalReviewCard` props: `proposal`, `lists`, `members`, `cards`, `canDecide`, `roleResolved`, `aiDisabledMessage`, `isSubmitting`, `isReplay`, `error`, `compact?`, `onDecide(decision, editedPayload?)`, `onRefresh()`, `onOpenCard?(cardId)`

- [ ] **Step 1:** Write failing component tests covering:
  - Rendering all 7 action types with `reason` and `assignmentWarning` (and hiding them cleanly when absent).
  - Partial approval checkboxes on `CREATE_CARDS_BATCH`, `BREAKDOWN_CARD_TASKS`, `LINK_DEPENDENCIES` (always visible on `PENDING`), disabling `Approve` when 0 items selected.
  - Clicking `"Edit"` expands editable inputs (`title`, `description`, `priority`, `listId`/`targetListId`, `startDate`/`dueDate`, `assigneeIds`) populated from board lists/members; unchanged submit calls `onDecide("APPROVE", undefined)`; edited submit calls `onDecide("APPROVE", editedPayload)`.
  - Direct 1-click `Approve` and inline confirm (`Confirm Reject` / `Cancel`) for `Reject`.
  - Fail-closed `"Checking permissions..."` when `roleResolved === false`, and read-only `"Only board Owners or PMs can approve or reject proposals."` when `canDecide === false`.
  - Banners for `idempotentReplay`, `decisionResultJson` (with `Open card` button), `OCC_CONFLICT` (`Refresh Proposals` button), `DEPENDENCIES_UNSATISFIED`, `PROPOSAL_EXPIRED`, `PROPOSAL_ALREADY_DECIDED`, `FORBIDDEN`, `AI_SERVICE_DISABLED`, and `Retry` button for retryable network/5xx errors.
- [ ] **Step 2:** Run `npx vitest run --pool=forks src/components/ai-copilot/__tests__/ProposalReviewCard.test.tsx` and confirm FAIL.
- [ ] **Step 3:** Implement `ProposalCardEditRow.tsx`, `ProposalReviewCard.tsx`, and export them from `src/components/ai-copilot/index.ts`.
- [ ] **Step 4:** Re-run component tests + `npx eslint` on the 3 files and confirm PASS.
- [ ] **Step 5:** Commit `feat(ai): implement ProposalCardEditRow and ProposalReviewCard for all 7 HITL actions`.

---

### Task 4: `BoardProposalsPanel` (Right-Side Slide-Over Drawer)

**Files:**
- Create: `src/components/ai-copilot/BoardProposalsPanel.tsx`
- Modify: `src/components/ai-copilot/index.ts`
- Test: `src/components/ai-copilot/__tests__/BoardProposalsPanel.test.tsx`

**Interfaces:**
- Consumes: `ProposalReviewCard`, Radix `DialogRoot`/`DialogContent` (right slide-over on desktop, full-screen sheet on mobile), `AiProposalFilterStatus`.
- Produces: `BoardProposalsPanel` with props `isOpen`, `onClose`, `boardId`, `proposals`, `filterStatus`, `isLoading`, `pendingCount`, `lists`, `members`, `cards`, `canDecide`, `roleResolved`, `aiDisabledMessage`, `decidingProposalIds`, `proposalReplays`, `proposalErrors`, `onFilterChange`, `onRefresh`, `onDecide`, `onOpenCard`.

- [ ] **Step 1:** Write failing tests covering: filter pills (`PENDING`, `ALL`, `APPROVED`, `REJECTED`, `EXPIRED`), pending badge count, `Refresh` button, empty/loading states, Kill-Switch notice while still displaying proposals read-only, and Escape/close handler.
- [ ] **Step 2:** Run `npx vitest run --pool=forks src/components/ai-copilot/__tests__/BoardProposalsPanel.test.tsx` and confirm FAIL.
- [ ] **Step 3:** Implement `BoardProposalsPanel.tsx` and export in `src/components/ai-copilot/index.ts`.
- [ ] **Step 4:** Re-run tests + `npx eslint` and confirm PASS.
- [ ] **Step 5:** Commit `feat(ai): add slide-over BoardProposalsPanel drawer`.

---

### Task 5: Wire Into `AiAssistantPage` & `AiCopilotDrawer` + Full Verification

**Files:**
- Modify: `src/pages/ai/AiAssistantPage.tsx`
- Modify: `src/components/ai-copilot/AiCopilotDrawer.tsx`
- Test: `src/pages/ai/__tests__/AiAssistantPage.test.tsx`, `src/components/ai-copilot/__tests__/AiCopilotDrawer.test.tsx`

**Interfaces:**
- Consumes: Tasks 2–4 components/store actions, `useRealtime()` (`client.onEvent`).

- [ ] **Step 1:** Write failing integration tests:
  - `AiAssistantPage`: header `Proposals` button opens `BoardProposalsPanel`, switches filters, renders `ProposalReviewCard` via `renderProposals`, handles `AI_PROPOSAL_UPDATED` from mocked `useRealtime()` (refreshes + shows toast only for external change), and keeps proposals readable when `aiDisabledMessage` is set.
  - `AiCopilotDrawer`: renders `ProposalReviewCard` (compact) when `activeConversationId` has proposals and subscribes to `AI_PROPOSAL_UPDATED`.
- [ ] **Step 2:** Run focused tests and confirm FAIL.
- [ ] **Step 3:** Wire `ProposalReviewCard`, `BoardProposalsPanel`, `loadBoardProposalMeta`, and `useRealtime().client.onEvent` into `AiAssistantPage.tsx` and `AiCopilotDrawer.tsx`.
- [ ] **Step 4:** Run full gates:
  - `npm run typecheck`
  - `npx eslint src/types/ai.ts src/apis/ai.api.ts src/stores/ai-copilot.store.ts src/components/ai-copilot src/pages/ai`
  - `npm test -- --run --pool=forks`
  - `npm run build`
- [ ] **Step 5:** Commit `feat(ai): wire HITL ProposalReviewCard, BoardProposalsPanel, and realtime updates`.
