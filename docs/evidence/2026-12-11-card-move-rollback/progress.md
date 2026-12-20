# SDD ledger — plan: docs/superpowers/plans/2026-12-11-card-move-failure-rollback.md

Base: ea79423. User approved reduced spec/plan and execution; review before commit, no push/PR.
Task 1: in progress. Added local rollback regression; running RED before source changes.
Ruling: use durable evidence ledger on Windows rather than bash-only skill workspace scripts. One scoped implementation, independent review before its only commit.

Task 1: complete — implementation, focused/full tests and Playwright verified; independent review has no remaining Critical/Important findings. Local commit is the final action; push/PR remains unauthorized.
Evidence: red.log, ui-red.log, review-red.log, review-green.log; full suite 112 files/998 tests PASS; typecheck-final/build PASS; scoped lint/Prettier PASS. Full lint and audit retain documented baseline findings.
Ruling: preserve enriched card metadata and reapply independent pending placements after resets/success, as reviewer requested. Both findings reproduced RED before fixes; revised DnD/UI 8/8 PASS and full suite PASS.
Ruling: extra metadata/feedback hook isolates UI state; no position-contract fix or backend edit. The ordering issue stays in its separate task document.
