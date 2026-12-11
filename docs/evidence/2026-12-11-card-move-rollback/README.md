# Card move rollback — execution evidence

Approved reduced spec/plan: 2026-12-11. Branch `feat/ws1-fe-native-ws`, base `ea79423`. Scope: Frontend rollback and card feedback; the position-contract issue remains a separate task. No push or PR authorized.

## Result

Failed moves restore the local preview without waiting for GET. Only the saving card is drag-disabled and shows `Saving move…`. A failed move retains `Move not saved`, Dismiss, and GET-only Check again controls. Online checks use the existing board refresh; they do not replay the mutation. A newly applied snapshot may confirm the desired stored position or report a changed position. The status-change caller now receives a failed result instead of incorrectly reporting success.

Ruling: small `useCardMoveFeedback.ts` hook owns pending/error/check state so DnD remains focused on preview placement. Existing mutation/session/OCC guards are retained. Confirmation describes the desired position stored on the server, not proof of who performed an operation; the separate ordering contract is not changed.

## Verification

| Check                             | Result                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------- |
| Initial local rollback regression | RED: failed preview stayed in destination                                       |
| New card feedback UI tests        | RED before UI implementation                                                    |
| Two review findings               | Reproduced RED, then 8/8 DnD/UI tests GREEN                                     |
| Full suite                        | 112 files, 998 tests PASS                                                       |
| Typecheck                         | PASS after correcting a missing boardId in a test label fixture                 |
| Production build                  | PASS; existing large-bundle warning                                             |
| Full lint                         | Baseline: 7 existing Knowledge Base errors, 4 existing warnings                 |
| npm audit                         | Baseline: 21 advisories, 12 moderate / 6 high / 3 critical; no dependency edits |
| Independent review                | Both Important findings fixed; no remaining Critical/Important findings         |

Exact commands and exit codes are in `commands.jsonl`. Verbose `.log` files are local and ignored by Git. The earlier typecheck exit 2 was a test fixture missing its required boardId, fixed before final typecheck/build.

## Playwright evidence

Real user-provided Workspace Owner session, board Thử 1 in Test Websocket; only QA card CARD-005 moved. `playwright-results.json` records the final run from a clean page reload: online save 200, offline rollback true, no automatic mutation replay, explicit manual retry 200, persisted in TO DO, zero pageerror events. Exactly three move requests were observed: online save, failed offline move, manual retry. The full-page screenshots were taken after mouse-up.

- [Saving indication](screenshots/01-saving.png): the move response was delayed to expose pending UI.
- [Offline rollback](screenshots/02-offline-restored.png): browser still offline, card back in DONE with retained error label and read-only check control.
- [Manual retry after recovery](screenshots/03-manual-retry-persisted.png): explicit drag to TO DO saved and persisted across reload.

The scenario source is saved as `playwright-scenario.js.txt`; it uses the existing authenticated Playwright context and contains no credentials. First-run historical HMR errors were excluded by reloading before the final run and resetting the error collector; the final result has no JavaScript errors. Browser network connectivity was restored. QA card is left in TO DO for inspection.

## Independent review

Fresh read-only reviewer checked the working diff against base ea79423. Two Important findings were fixed before commit:

1. Success preview used a sparse move acknowledgement and could lose enriched labels/assignees. It now preserves current card data and acknowledges only move fields.
2. Cancel/no-op or another successful move could reset another pending placement. Resets and reconciliation now reapply pending placements.

Reviewer re-read the revised diff and confirmed both findings closed, with no remaining Critical or Important issues. Review did not rerun full gates; their evidence is recorded above.

Final changed-file ESLint, Prettier and git diff --check also passed. The only post-review source change was correcting the boardId of a label in a test fixture; production behavior stayed unchanged.
