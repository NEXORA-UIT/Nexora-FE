# Task 1 — execution evidence

Approved 2026-12-08. Branch `feat/ws1-fe-native-ws`, base `6130257c8a020ab8bc36f8a309e0e00aa25949d8`.
Worktree: `C:/Users/ADMIN/.codex/worktrees/nexora-task1/Frontend`.
Status: implementation in progress. Backend notification event and two-session integration required for final acceptance. No push/PR authorized.

> **Note:** Verbose raw `.log` files (~16,000+ lines) were pruned from this folder before PR merge review; all summary markdown files and `commands.jsonl` are retained for traceability.

## A2.1 — Native WebSocket client

Implemented and independently reviewed on 2026-12-09. The client uses native browser WebSocket, validates backend UUID board IDs, serializes JOIN requests to match the server's boardless ERROR frame, reconciles pending JOIN/LEAVE acknowledgements, retries transient auth validation with backoff, and forwards the two planned user-scoped invalidation events. It ignores stale socket callbacks and cancels timers/auth work on disposal.

Final gates and review are summarized in `a2.1-summary.md` and `a2.1-review.md`. The full Frontend suite passed 944 tests; full lint still has the same 7 existing errors and 4 warnings recorded in the baseline section above. The backend notification event contract and two-session browser integration are still required before Task 1 acceptance.

## Baseline before source changes

| Command | Exit | Result |
| --- | --- | --- |
| npm run typecheck | 0 | PASS |
| npm run lint | 1 | 7 existing errors, 4 warnings |
| npm test -- --run --pool=forks | 0 | 107 files, 905 tests passed |
| npm run build | 0 | PASS; existing bundle-size warning |

Lint errors: `knowledge-base.api.ts:150`, `DocumentDropzone.tsx:6`, `DocumentTable.tsx:80`, `knowledge-base.store.ts:59,84,101,113`, all `@typescript-eslint/no-explicit-any`.
Tests include existing stderr diagnostics (React act, React Router future flags, jsdom navigation/network diagnostics); this is not a warning-free run.

Logs `baseline-1.log` through `baseline-4.log` correspond to the commands above. `commands.jsonl` records command, timestamps and exit code. npm installation regenerated only line endings of `public/mockServiceWorker.js`; that generated change was restored.

Existing worktrees inspected: untracked files are prior QA probes/evidence; no uncommitted product source found. Three local notification fixes are retained in the branch base.

## A1 after fixes

The first independent review found three Important auth/session races. Regressions reproduce them and now pass. The second independent review confirmed A1 ready for a local commit; its one minor test gap was strengthened to a server-style 401 and re-reviewed.

| Check | Result |
| --- | --- |
| npm test -- --run --pool=forks | 107 files, 925 tests passed |
| npm run build | PASS |
| npm run typecheck | PASS |
| ESLint on five changed source/test files | PASS |
| Prettier check on five changed source/test files | PASS |
| Full npm run lint | FAIL at baseline: 7 existing Knowledge Base errors, 4 warnings |
| npm audit | 23 existing dependency advisories: 12 moderate, 8 high, 3 critical |

Reviewer report: second read-only review found no Critical or Important findings; no new findings after the real 401 test correction. The reviewer supplied verification evidence but did not rerun the gates.

## Part B — safe board refresh and title/description conflict handling

Implementation and scoped verification are summarized in `b-summary.md`. After fixing ten independent review findings, the final targeted runs passed: board hook 81/81, edit-conflict hook 10/10, card header/drawer 27/27, and board-page tests 13/13. Typecheck, changed-file ESLint, Prettier and `git diff --check` passed. The final independent review found no remaining concrete issues and marked B2 ready for local commit. Full repository gates and build remain Part D; the backend event and joint integration check with the other owner are still required for Task 1 acceptance.

## Part C — notification invalidation and polling fallback

NotificationCenter now polls the unread count every 30 seconds only while authenticated, visible, and disconnected. Hiding the tab clears the timer; returning while disconnected refreshes immediately and restarts the interval. Reconnect refreshes once and stops polling. Count and list requests coalesce invalidations per auth session, and a new session can load without waiting for an old session's request. Notification events only invalidate REST data; errors retain the previous count and no toast is added.

RED evidence is in c-polling-red.log. Final verification: NotificationCenter and notification-target tests 147/147, npm run typecheck, scoped ESLint, Prettier, and git diff --check all passed. Logs are recorded in commands.jsonl. Independent review found no issues and confirmed the added cross-session count assertion; see c-review.md. Backend NOTIFICATION_CREATED delivery and joint two-session integration remain required for Task 1 acceptance.

## Part D — dependency cleanup, full gates and integration boundary

Part D results are summarized in `d-summary.md`. Socket.IO dependency/configuration was removed from Frontend, and Vite already had the correct `/realtime` WebSocket proxy. The full test suite passed 992 tests and build/typecheck passed. Full lint retains 7 existing errors and 4 warnings; `npm audit` reports 21 advisories. The independent review found no Critical or Important issues; its evidence traceability note was fixed and confirmed, see `d-review.md`. Backend branch `feat/realtime-websocket` has no `NOTIFICATION_CREATED` source event yet, so joint integration and Task 1 acceptance remain pending. No push or PR was made.
