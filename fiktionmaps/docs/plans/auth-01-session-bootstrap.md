# 01 — Restore a session on first load

**Status** Ready for baseline. [Review sequence](2026-12-29-auth-performance-review.md)

## Boundary

Start with a fresh browser load of `/en`. Finish when AuthProvider marks authentication ready and the UI reflects the correct identity and permissions. Cover an existing session and an anonymous visitor. Exclude submitting credentials, logout, recovery, redirects, Proxy migration, changing role policy and global client refactors.

At `c476ac1`, the locale layout mounts `context/auth-context.tsx`. Its effect calls `getSessionBootstrapAction` in `lib/actions/auth/auth.actions.ts`. This calls `getAuthenticatedUser`, then `getCurrentUserProfileAction` → `getSessionAccount` → `getAuthenticatedUser` and a full profile read. Trace actual requests before inferring duplication from function calls. Inspect `lib/auth/auth.service.ts`, `lib/auth/auth.supabase.ts` and the users adapter for that path only.

## Steps

- [ ] Adapt only the needed fixture and build scripts from the backup. Add a browser test recording bootstrap POSTs and elapsed time from navigation until ready. Record middleware, action and RSC work separately.
- [ ] Run the baseline and set latency targets for this route. The previous 70 ms p50 and 75 ms p95 targets applied to a synthetic POST on /login. Keep it as a separate comparison if useful.
- [ ] Test skipping anonymous bootstrap first. Use a project cookie hint only for UI initialization. Include chunks, unrelated cookies and PKCE verifier cookies.
- [ ] Reuse the verified ID inside this action. If needed, add a narrow role and onboarding read through the users port, adapter, use case and query. Preserve full account consumers. Measure after each change.
- [ ] Compare anonymous, member, moderator, invalid session, missing profile and two simultaneous users. Check stale responses, signed-out UI, hydration and static rendering. Verify no sensitive profile fields reach the browser.

## Acceptance

| Scenario | Target for bootstrap alone |
|---|---|
| Anonymous without a project session | Zero bootstrap POSTs and zero session reads from Auth or DB |
| Valid returning user | At most one POST, one verified identity lookup inside the action, one narrow profile query and zero avatar reads |
| Invalid session or failed access read | No privileged UI or private data, ready state resolves |
| Concurrent users | Each receives only their own identity and flags |
| Public rendering | Same prerender classification and no server auth dependency in root layouts |

Count public catalog requests separately. Record POST count, identity calls, profile and avatar reads, cookie reads, response and ready-time p50/p75/p95 before and after. Attach browser evidence, exact files, test results, limitations and commit before closing. Stop here before login.
