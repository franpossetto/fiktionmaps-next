# 02 — Password login

**Status** Implemented after [bootstrap](auth-01-session-bootstrap.md). [Results and reproducible checks](../reference/password-login.md). [Review sequence](2026-12-29-auth-performance-review.md)

## Boundary

Start when a visitor submits the password form on `/en/login`. Finish when the intended destination shows the correct session. Exclude signup, OAuth, recovery, logout, the modal's independent UX and changes to middleware. Smoke-test the modal because it shares the login callback.

At `c476ac1`, `components/auth/auth-page.tsx` calls the login callback in `context/auth-context.tsx`. It calls `signInAction` and then `getCurrentUserProfileAction`. Trace credential verification, cookie writes, profile access, subsequent render and navigation separately. Recheck this path after phase 1.

## Steps and acceptance

- [x] Establish a fresh baseline for successful and failed login. Measure the browser from submit to usable destination, plus action duration and upstream calls. Set targets before changing code.
- [x] Evaluate returning minimal access flags with the verified sign-in result. Avoid an extra profile POST, avatar read or unnecessary repeat verification within the same action.
- [x] Verify valid credentials, invalid credentials, incomplete onboarding, missing access data, staff flags and safe return destinations. Check session continuity on reload and isolation across browser contexts.
- [x] Verify a failed attempt never shows the wrong account. Check that a late bootstrap cannot overwrite a successful login.
- [x] Record files, before/after request counts, p50/p75/p95, tests, exceptions, residual risks and commit. Review the result before starting logout.

## Open performance target

- [ ] Keep valid submit-to-destination p75 within 5 ms of the baseline while preserving correct onboarding, one login POST and the narrow access read. The previous implementation started navigation before access was available and could land on the wrong page. Keep this result separate from the reduction in cumulative POST duration. Review before logout.
