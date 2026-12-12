# Card order — execution evidence

Branch: `feat/ws1-fe-native-ws`. Base: `c4ff8f6`. Implementation and independent review were approved. On 2026-12-12 the user waived further testing/Playwright and allowed push only if the entire issue's completion criteria are satisfied.

## Current state

Implementation, previously run automated gates and read-only code review are complete. Additional Playwright acceptance was waived by the user on 2026-12-12, not passed. The order fix is ready for a local commit. Issue FE #12 is not fully accepted: two-client integration lacks evidence and Backend source still has no NOTIFICATION_CREATED / AI_PROPOSAL_UPDATED event. The conditional push authorization therefore does not apply; no push/PR is performed.

| Check | Result |
| --- | --- |
| DnD regression before implementation | RED: 6 order/index cases failed (`red.log`) |
| Mutation regression before implementation | RED: insertion/append cases failed (`mutation-red.log`) |
| Focused hooks/API suite | 196 PASS (`focused-green.log`) |
| Full suite | 112 files / 1,005 tests PASS (`tests.log`) |
| Typecheck | PASS (`typecheck.log`) |
| Build | PASS (`build.log`); existing large bundle warning |
| Changed-file ESLint | PASS (`scoped-lint.log`) |
| Final changed-file Prettier | PASS (`prettier-final.log`) |
| Full lint | Existing baseline 7 errors / 4 warnings (`lint.log`) |
| npm audit | Existing baseline 21 advisories: 12 moderate, 6 high, 3 critical (`audit.log`) |
| Independent read-only review | No Critical, Important, or Minor code findings in approved happy-path scope; browser pointer geometry must still be verified |

Two board integration fixtures were updated to return the saved card from the success GET; the new success refresh otherwise retrieved their deliberately static pre-move snapshot. Production code now sends zero-based insertion indexes, inserts by index locally, and refreshes canonical sibling positions/versions after success through the existing mutation barrier. Same-list drag-end recomputes from confirmed order rather than applying an already-moved preview twice.

## Playwright waived by user

The localhost:5173 server serves another checkout, so a separate worktree server/browser was opened on localhost:5174. It had no user login. No authenticated order verification or new screenshots were produced for this revision. Browser pointer geometry remains unverified; the user explicitly waived this step rather than continuing login/testing.

Scenario prepared at `D:/Document/TÀI LIỆU ĐỒ ÁN 1/Nexora/artifacts/task1-ui-2026-12-11/order-happy-path.js`. It moves only CARD-005 using the existing cards as anchors, checks empty-column / cross-list middle / same-list first / same-list last / same-list middle, logs index/status/order, reloads, and captures saved/reloaded screenshots. It has not yet run against the authenticated server in this revision. Inspect screenshots/order if pointer geometry causes a mismatch before changing code.

No further tests are run after the waiver. Retain the prepared scenario for later integration. Commit the reviewed order implementation locally, leave FE #12 open with integration pending, and proceed to AI #6 brainstorming. Do not report this as full issue acceptance or push based on the conditional authorization.
