# Staff contributions baseline

**22 December 2026 · [Methodology](PERFORMANCE.md) · [100 measurements](performance-results/baseline.json) · [3 smoke tests](performance-results/smoke.json)**

The pending queue became usable in **817 ms cold and 842 ms warm at p50**. At p95 it took **3,149 ms cold and 1,588 ms warm**. The first byte usually arrived in about 11 ms, well before the streamed queue was ready.

The only measured URL was `/en/contributions?status=pending&kind=place`. All 100 loads displayed four pending rows. The page ignores `kind` and the repository looks up labels for the entity types returned. This run observed place lookups only. A different queue can include other types even with this URL.

## Results

Each mode contains 50 observations. Times are milliseconds. Auth and query totals sum the durations of individual HTTP calls, including overlapping requests. The document rows below are subsets of the full-window query totals.

| Metric | Cold p50 | Cold p75 | Cold p95 | Warm p50 | Warm p75 | Warm p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TTFB | 11.3 | 11.9 | 14.4 | 10.9 | 11.6 | 14.4 |
| Usable queue | 817.3 | 912.7 | 3,148.5 | 842.4 | 929.8 | 1,587.5 |
| LCP | 652 | 672 | 3,156 | 652 | 876 | 1,440 |
| CLS | 0 | 0 | 0 | 0 | 0 | 0 |
| Server render | 513.3 | 602.3 | 2,821.3 | 502.7 | 650.1 | 1,300.8 |
| Auth calls | 3 | 3 | 3 | 3 | 3 | 3 |
| Auth total | 721.3 | 828.8 | 2,265.5 | 715.7 | 806.9 | 1,588.6 |
| PostgREST queries | 7 | 7 | 7 | 7 | 7 | 8 |
| PostgREST total | 1,637.2 | 1,847.1 | 9,776.5 | 1,699.6 | 2,291.1 | 4,072.4 |
| Document queries | 4 | 4 | 4 | 4 | 4 | 4 |
| Document query total | 963.0 | 1,064.2 | 6,064.6 | 953.8 | 1,226.4 | 2,163.0 |
| Contributions query alone | 258.1 | 304.2 | 2,018.4 | 261.1 | 341.0 | 867.0 |
| Browser request starts | 77 | 77 | 77 | 83 | 83 | 83 |
| Transferred bytes observed | 3,490,509 | 3,490,516 | 3,490,525 | 131,516 | 131,531 | 131,537 |

**Database visibility is limited to PostgREST.** The 705 reads include gateway, network and database time. Supabase exposed no separate database duration to the harness. SQL statement counts and execution times are unavailable. The `dbMs` field is null throughout.

## Reading the results

- Each document fetched the staff profile, avatar focus, contributions and place labels. Server actions added the profile, avatar focus and last city check-in. Five navigations also triggered a places read from an RSC request.
- The 301 Auth calls comprised three user lookups per navigation from server actions and one initial JWKS request. Cookie reads and local JWT verification are outside that count. All 1,006 captured Supabase calls returned HTTP 200.
- Server waits were visible on slow loads. For example, sample 51 took 4,342 ms to show the queue, including a 3,532 ms render. Two document reads each lasted over 2,800 ms. The traces cannot attribute that delay to PostgreSQL alone.
- The warm median transferred 96.2% fewer observed bytes. Six browser requests were still open at the cutoff on every warm load, compared with zero cold. Bytes include only what Chromium reported by that point. Every load also recorded a 404 for the Vercel Analytics script on local Next and a canceled script event. These counts can overlap.
- The 25 ms difference between median usable times and the wider spread at p95 describe this run. Each p95 is the 48th ordered observation out of 50. The fixed cold-first order, live backend, cache state and network variability limit causal conclusions.

## Run record

The local production build used Next.js 16.1.6 with webpack, Node 22.19.0, Playwright 1.65.0 and Chromium 158.0.8127.18 on an Apple M4 running macOS. The web server ran on loopback with the approved production Supabase backend, a staff session and the cookie/RLS path. The hosted web tier and its CDN are outside this baseline. No application, cache, access-control or schema changes were made.

Application revision `ca3e7eea5055b7d37a7aba4088e19cd275fd1777`, build `YctPfjY2ddGicsw3seZiN`. The final three smoke loads finished at 14:40:35 UTC. The subsequent 100 sequential loads ran from 14:40:35 to 14:46:10 UTC in a fresh server process. Each pair used a fresh signed-in browser context and then a second page in that context.

Earlier instrumentation trials were excluded. A browser exception during setup prompted matching server and browser time zones. Two series stopped after 12 and 9 complete samples when server work was still in flight. The final protocol tracks whole server actions and waits for server telemetry to settle. The published series contains all 100 consecutive measurements under that protocol, with no outlier removal or sample replacement.

## Recommended instrumentation

1. Correlate anonymized request IDs with Supabase gateway and PostgreSQL statement telemetry. Record planning and execution durations separately from network time. Keep query parameters and user data out of artifacts.
2. Add spans for middleware claims verification, session reads, the staff gate, table query and streamed rail. Label cache hits and retries so local work is visible alongside remote calls.
3. Add a client readiness mark when the queue has hydrated and its controls are interactive. Capture sanitized browser resource categories for unfinished requests and compare lab LCP and CLS with field observations.
