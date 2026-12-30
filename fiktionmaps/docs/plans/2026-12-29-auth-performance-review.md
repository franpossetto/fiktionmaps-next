# Authentication review by flow

## Phase 0 — complete

The implementation baseline is `c476ac1`. Local branch `backup/auth-review-2026-12-29` preserves the earlier broad intervention at `e7967e4`. Inspect individual changes with `git diff c476ac1 e7967e4 -- <path>`. Keep this backup separate from the delivery branch. The old report and test scripts are available in that commit under `fiktionmaps/docs/reference/auth-audit.md` and `fiktionmaps/scripts/auth/`. Their results describe that experiment only.

Work starts on `feature/auth-session-bootstrap`. The bootstrap implementation is in `3c39a8b`. See the [login measurements](../reference/password-login.md) before moving to logout. No application changes have been accepted from the backup.

## Sequence

| Order | One operation per review | Evidence needed | Status |
|---|---|---|---|
| 1 | [Restore session on public page load](auth-01-session-bootstrap.md) | Browser requests, identity, access, ready state | Implemented in `3c39a8b` |
| 2 | [Password login](auth-02-login.md) | Submit to destination, cookie and profile access | Functional checks passed, latency target open |
| 3 | Logout | Same browser before and after, failed sign-out, history navigation | Queued |
| 4 | Refresh on protected navigation | Valid, renewable, expired and rejected sessions, redirects and cookie chunks | Queued |
| 5 | Settings page | One render, verified identity and private profile | Queued |
| 6 | Contributions queue | Staff denial and access, separate ranking queries from permissions | Queued |
| 7 | Save personal profile information | Server Action validation, authenticated owner and denied writes | Queued |
| 8 | Replication | Pick one comparable operation, remeasure and audit independently | Queued |

Review password recovery and OAuth separately. Track the Next.js Proxy migration as its own change. Keep moderation totals, image variants and unrelated catalog permissions out of the first flows.

## Working agreement

1. Start with one entry point, its visible outcome and a file list. Trace shared code only along this path. Record every call, its purpose and the security guarantee it provides.
2. Measure the unchanged flow first. Define acceptance criteria before editing. Change one thing at a time and repeat the same measurement. Revert regressions within the flow.
3. Verify browser behavior and server authorization separately. A cookie can indicate a possible session. Only verified identity and server-side permission checks can authorize access. Never persist private decisions across requests.
4. Keep navigation checks, Server Actions and RSC renders separate in the trace. Count local verification, upstream Auth calls, refreshes, cookie reads and SQL API calls separately. Use React cache for render reuse. Pass verified IDs explicitly inside an action.
5. Stop after one reviewed flow. Record the outcome and commit that flow with its tests. Replicate only after the pattern has been demonstrated and its exceptions documented.

## Measurement and closure

Use a disposable build and synthetic sessions. Keep the same fixture latency, build mode, warmup, sample size and route for each comparison. Start with three warmups and 40 samples at 12 ms per fixture response. Record p50, p75 and p95 in ms. Repeat alternating runs when variance obscures the result. Investigate sustained p75 increases above 5 ms. Any authorization or isolation failure blocks acceptance. Never run production writes or migrations for benchmarks.

Each flow record must include scope, excluded work, files changed and reasons, baseline and final traces, metrics, scenarios and failures, retained security checks, limitations, reusable decisions and commit ID. Move verified decisions into `docs/reference/` after acceptance. Retire completed plans once they add no further value.

## Separate security review

Prioritize the profile privacy and broad write grants flagged in migrations 010, 018, 031 and 034. Verify deployed RLS, grants and Storage policies with authorized access. Audit admin-only mutations and contributor ownership per operation. The backup contains proposed protections that are absent from this baseline. Keep those findings visible until independently resolved.
