# A1 independent review

Initial independent review identified three Important issues: `useSession` cleared auth on temporary `/auth/me` failures; rotating refresh token was mistaken for a new session; a global refresh queue let one account’s failure reject another account’s requests. Regression tests reproduced the failures.

Fixes use a stable login generation, a refresh promise owned by that generation, identity-checked cleanup, delayed same-session 401 retry using the current access token, and logout only on confirmed invalid-session response.

Second independent review: ready for local commit, no Critical/Important findings. It noted the account-switch test used generic Error and did not exercise the invalid-session path; the test now uses `ApiError(401, UNAUTHORIZED)`, verifies account B keeps its credentials/profile, and passed 14/14 focused tests. Reviewer reconfirmed ready; no new findings.

Review was read-only and covered the five source/test files. Reviewer did not rerun the gates. Full gates are recorded in `commands.jsonl` and the corresponding logs.

Final confirmed test change: account A `/auth/me` now rejects with `ApiError(401, UNAUTHORIZED)` while account B is active; the test asserts B retains authentication, credentials and profile. Reviewer re-confirmed ready for local commit. Current focused test 14/14, typecheck0, changed-file lint0, format0. Full suite 107 files / 925 tests and build0 were recorded immediately before this test-only strengthening.
