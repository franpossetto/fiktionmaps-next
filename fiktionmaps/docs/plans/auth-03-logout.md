# 03 — Logout

## Scope

From selecting Sign out to the localized login page with a guest session. Check failed sign-out and navigation back to a protected page. Middleware and refresh remain separate.

## Results

The original client cleared its state even when the action returned an error. The client now checks the result before clearing state and navigating. The user menu displays an error toast on failure and disables sign-out while loading.

The initial successful smoke test took 369 ms with one action POST and two Auth calls. The final local run used three warmups and 40 samples with a 12 ms synthetic Auth response delay. Logout p50 / p75 / p95 was 340 / 360 / 373 ms. A comparable 40-sample baseline has not been collected, so no latency improvement is established.

The browser test verified one action POST, cookie removal, guest state, protected history and reload. A simulated failed logout retained the session and displayed an error. The fixture observed one user lookup and one logout call per attempt. Real Supabase behavior and deployed latency remain unverified.

## Reproduce

From the app directory, run `bash scripts/auth/run-login.sh --logout` with Playwright and Chromium installed. The runner uses a disposable build and synthetic Auth. No production writes are involved.

## Next

Review this result before starting protected navigation refresh (step 4).
