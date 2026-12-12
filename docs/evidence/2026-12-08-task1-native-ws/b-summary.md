# Part B — Safe board refresh and card edit conflict

- Worktree: `C:\Users\ADMIN\.codex\worktrees\nexora-task1\Frontend`
- Branch: `feat/ws1-fe-native-ws`
- Scope: approved plan Part B only. No push or PR.

## Implementation

- Split initial/board-switch loading from background board refresh. Network and server errors preserve the loaded board and selected card; confirmed 401/403/404 clears the board snapshot and selection.
- Ignore responses from an old board or authentication session. If a card or board mutation overlaps an older board snapshot, discard that snapshot and refresh again after the mutation settles.
- Added one board status message for realtime reconnect and failed refresh. The existing duplicate Live/Reconnecting badge was removed.
- Added a card-local, memory-only title/description draft model. A changed server version preserves the draft, shows a read-only latest version beside it, and pauses autosave while conflicted.
- Conflict Save sends only changed fields with the `updatedAt` from the displayed server version. A later 409 keeps the draft and displays the newly loaded version; it does not retry automatically. Edits typed during a slow save remain visible for comparison.
- No localStorage/sessionStorage draft persistence was added; persistence remains Task 2.

## Verification

- Final regression pass after independent review findings: `useBoardDetail` 81/81, `useCardEditConflict` 10/10, card header/drawer 27/27, and board-page tests 13/13. Both access-denial barrier directions also pass in a focused 2-test run.
- `npm run typecheck`: exit 0 (`b-final-typecheck.log`).
- Changed-file ESLint: exit 0 (`b-final-lint.log`).
- Prettier check: exit 0 (`b-final-prettier.log`).
- `git diff --check`: exit 0.
- Ten new regressions were confirmed red before their fixes: mutation refresh ordering, initial-load/transient-refresh race, dirty description preservation, both directions of the access-denial barrier, stale mutation after session switch, normalized title draft, blocking a draft save during the account-switch transition, delayed save response ordering, and same-timestamp snapshot ordering. Red logs are `b1-mutation-race-red.log`, `b1-initial-load-race-red.log`, `b2-preserve-other-draft-red.log`, `b1-access-barrier-refresh-red.log`, `b1-access-barrier-load-red.log`, `b1-session-mutation-red.log`, `b2-normalized-title-red.log`, `b2-session-submit-race-red.log`, `b2-late-save-response-red.log`, and `b2-equal-timestamp-save-response-red.log`.
- Final green logs are `b1-hook-regressions-green.log`, `b1-access-barrier-regressions-green.log`, `b2-edit-conflict-regressions-green.log`, `b2-card-detail-regressions-green.log`, and `b-final-board-page-tests.log`.
- Full repository gates, `npm audit`, and build remain Part D. Those results are not claimed here.

## Manual review and integration still needed

The UI regression tests cover typing a title and description, receiving a newer server snapshot, comparing both versions, blocking blur/debounce autosave, explicitly saving, preserving drafts during another field's save, ignoring writes/responses from an earlier auth session, and keeping the newest snapshot when a delayed response arrives, including a same-timestamp case. The final independent review found no remaining concrete issues and marked B2 ready for a local commit. Final Task 1 acceptance still requires the other owner to supply the backend board/card change event and both owners to verify reconnect/event-driven refresh together.

Suggested manual check when that event is available: open the same board in two Workspace Owner sessions; type a title and description in session A; update and save those fields in session B; let A receive the board refresh; confirm A shows its draft beside the server version, blur does not send a write, and clicking Save sends one OCC update against the displayed server timestamp.

Commands and exit codes are recorded in `commands.jsonl`. Per-command logs are kept locally in this evidence directory; the repository ignores `*.log` files.
