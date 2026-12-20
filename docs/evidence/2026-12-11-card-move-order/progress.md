# SDD ledger — plan: docs/superpowers/plans/2026-12-11-card-move-order.md
Base: c4ff8f6. User approved spec/plan and execution. Happy path only; no backend edits; review before local commit; no push/PR.
Task 1: in progress. Added insertion index and same-list regressions before source changes.
Ruling: use durable evidence ledger on Windows instead of bash-only skill workspace scripts, as in preceding task.

Task 1: automated verification complete; real Playwright acceptance pending Workspace Owner login. No commit yet.
Fresh verification: 112 files/1005 tests PASS; typecheck/build/scoped lint/final Prettier PASS. Full lint/audit retain baseline findings.
Read-only reviewer review_card_order found no code findings, conditional on fresh Playwright pointer geometry validation.
Ruling: localhost5173 serves a different checkout; this worktree runs at5174. New Playwright process has no auth session; wait for user login instead of fabricating screenshots or bypassing authentication.
Ruling: same-list end calculation uses confirmed order to avoid applying preview insertion twice. Static integration fixtures updated so successful GET reflects server move state.
Next: user logs in at5174, run prepared order-happy-path.js via interactive harness. Test script and acceptance criteria are indexed in README. After QA and review, commit locally only, then brainstorm AI #6.

Task 1: complete for local handoff under user waiver 2026-12-12. User explicitly skips further tests/Playwright; no new runtime/browser verification claimed. Code reviewed with no findings; earlier 1005 tests/typecheck/build and scoped checks are recorded.
Ruling: conditional push requires all FE #12 criteria. Backend source has no NOTIFICATION_CREATED or AI_PROPOSAL_UPDATED and no two-client acceptance evidence, so do not push/PR or close issue. Commit local reviewed order fix, then read-only AI #6 brainstorming.
