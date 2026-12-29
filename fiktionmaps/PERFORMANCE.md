# Measuring the staff contributions queue

This benchmark opens one URL, `/en/contributions?status=pending&kind=place`. It measures direct document loads of a local production build with the application's real session, role checks and Supabase calls. See [BASELINE.md](BASELINE.md) for the first run.

## Reproduce the run

**This checkout points at production Supabase. Obtain explicit approval before building or running against it.** Static generation reads data during the build. The benchmark uses a loopback web server and contacts the configured backend. It does not exercise the hosted web deployment.

From `fiktionmaps/`, use Node 22.19.0, npm, a graphical session, the application's approved environment and an onboarded moderator or admin. Keep the same backend and environment from build through measurement. Leave port 3219 free. Avoid competing workloads and other clients of this server.

```sh
npm ci
npx playwright install chromium
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run perf -- --allow-production-backend
```

The routes shown in the dashboard come from the latest completed run. Add URL paths to `scripts/performance/ROUTES.json`, one per JSON string, to make them part of the next run. The dashboard home lists each route. Clicking a row opens its own metrics view. Add a route such as `/en/fictions` to measure it. To measure only selected routes for one run, use `--routes=/en/map,/en/fictions`. Each completed run is stored separately, and the newest result appears in the route detail. To compare after a code change, rebuild and run again with `--compare=after-change` in the same command. This keeps the comparison run separate from the original baseline. Check each route’s smoke file before reading its 100-sample baseline.

Sign in in the Chromium window within ten minutes. The runner takes only the Supabase session cookies into memory and closes that window. It starts its own `next start` processes on 127.0.0.1. It requires a production build and accepts no external application URL. The normal login flow is setup and excluded from all samples. No actions on the queue are clicked.

- Add `--smoke-only` to stop after the three checks. The full command always starts with three smoke loads, in cold, warm, cold order. It proceeds only if all three succeed.
- Each phase starts a new Next process and a new headless Chromium process. The main phase runs 50 consecutive pairs, **100 navigations total**, with no concurrency between navigations. Within each load, the app runs its usual parallel reads, prefetches and server actions.
- **Cold** means a fresh browser context seeded with the session cookies. **Warm** means a fresh page in the same context immediately after its cold page closes. This measures browser reuse. It does not clear browser or server caches and does not represent a cache-empty database or a hard refresh. HTTP cache and site storage can carry over. Neither is a hard reload or a client-side transition. Server, database, OS and CDN caches are left alone. The first document in each phase includes process warm-up.
- Chromium uses a 1440 × 900 viewport, en-US and UTC. Next also runs in UTC so the browser and server format dates consistently. There is no artificial network or CPU throttling. Record machine, browser, revision, queue size and connection conditions when comparing runs.
- Results land in a new ignored `performance-results/run-*/` directory. Each phase checkpoints samples after every successful navigation. Only a file with `finished` and the intended sample count is complete. A redirect, missing queue, page exception, failed Supabase call, incomplete server telemetry or timeout stops the run. Preserve partial results separately and investigate before repeating. Do not mix phases or replace slow samples.

Run `node scripts/performance/verify.mjs` offline to check the published results, or append the path to a completed run directory. It checks sample order, phase boundaries, build identity, call totals and quantiles, and prints separate document query metrics.

## What each number means

The browser clock starts at navigation start. Once usable content, the load event and the first completed Next server action have all been observed, the runner waits two seconds and then for pending Next server actions and Supabase calls to finish, with a 200 ms quiet interval for server telemetry. The runner checks the server again at page teardown. The extra interval allows the app's 1.5 s deferred city check-in read to start. Browser network idle alone missed some server work in testing. The usable check has a 20 s timeout and the action and drain stage a 30 s deadline, with a further 30 s ceiling on any outstanding telemetry during teardown. These are harness timeouts. Late background activity can fall outside this window.

| JSON field | Observation |
| --- | --- |
| `ttfbMs` | Navigation Timing `responseStart`, including connection setup. A streamed shell can arrive before the table. |
| `usableMs`, `rows` | First animation frame where the enabled, laid-out queue selector displays “Pending review” and the first pending row link or the “Nothing to show” state has a layout box. The selector's text depends on the Radix client UI. This approximates readiness without interacting with a record. |
| `lcpMs`, `cls` | Last buffered Largest Contentful Paint candidate and maximum layout-shift session score during observation. Exclude recent input and start a new window at a 1 s gap or 5 s elapsed. CLS is unitless. These are lab observations with no user input. |
| `requests`, `bytes` | Chromium DevTools Protocol HTTP(S) request starts including redirects, cache hits and prefetches. Sum encoded lengths of completed transfers and redirect responses. For canceled or unfinished transfers include only the response and data bytes reported up to the cutoff. This excludes server-to-Supabase traffic. |
| `pending`, `httpErrors`, `failed`, `issues` | Browser requests still open at cutoff, HTTP responses of 400 or above, loading failures including cancellations, and sanitized details. These can overlap. Inspect them even on successful page loads. |
| `renderMs` | Next's OpenTelemetry `AppRender.getBodyResult` span for the document only. It stays open through streamed rendering and includes waits for data. It excludes middleware, the separate server actions and browser work. |
| `authCalls`, `authMs` | Count and sum of server HTTP round trips to Supabase Auth, including JWKS fetches when present. Local cookie reads and local claims verification have no HTTP call. |
| `queryCalls`, `queryMs` | Count and sum of Supabase PostgREST requests. Each is a query at the application boundary and may include multiple PostgreSQL operations. Includes transport, gateway, RLS, execution and response delivery. |
| `dbMs` | Sum of database durations only if every PostgREST response exposes `Server-Timing: db;dur=…`. Otherwise null. SQL statement counts and execution plans require database-side telemetry. |
| `calls` | Individual server calls grouped by Auth and REST, with endpoint name, request source, status and milliseconds. No cookie, token, URL parameters, profile data or response body is saved. |

The benchmark-only Node preload observes Undici from request creation through response trailers, including retries. Calls are collected on the dedicated server during each page load. The source identifies document, server action or React Server Component (RSC) requests. Automatic background work counts when it falls within the window. **Concurrent durations overlap.** Never add these sums to render time or infer middleware latency by subtraction.

For each mode and metric, sort the finite observations and select one-based rank `ceil(p × n / 100)` for p50, p75 and p95. Retain zeros and all outliers. Each summary gives its own `n`. A missing metric has zero observations and null quantiles. Smoke results are stored separately. Keep the raw sample order when investigating drift.

## Discovery

Next.js 16.1.6 App Router uses React 19, TypeScript, next-intl and the repository's webpack build. Before this harness, the project had ESLint, Knip, TypeScript build checks and standalone verification scripts for imports and MCP. It had no configured browser benchmark suite. The root layout mounts Vercel Analytics. Other existing signals include application error logs, Next build output and Next's built-in trace spans. No application Web Vitals reporter or database timing exporter was configured. Playwright and the OpenTelemetry API and trace SDK are development dependencies. Only the measured server loads the span processor.

### Route inventory

The production `.next/app-path-routes-manifest.json` has 50 localized patterns, including the auth callback. Prefix every path below with `/en` or `/es`, using just the prefix for the home page. Middleware handles unprefixed locale selection. Route groups are omitted.

| Area | Paths |
| --- | --- |
| Browse | `/`, `/map`, `/scenes`, `/contributors`, `/cities/[slug]`, `/fictions`, `/fictions/[slug]`, `/fictions/[slug]/places/[placeId]`, `/fictions/[slug]/scenes/[sceneId]`, `/fictions/pco2/[slug]` |
| Identity | `/login`, `/onboarding`, `/username`, `/auth/callback`, `/auth/update-password`, `/oauth/consent` |
| Account | `/profile`, `/profile/contribute`, `/settings`, `/u/[username]`, `/u/[username]/wishlist` |
| Staff | `/contributions`, `/contributions/[contributionId]`, `/contributions-archived` |
| Submissions | `/contribute/credits`, `/contribute/fiction`, `/contribute/place`, `/contribute/place-relationship`, `/contribute/scene`, `/contribute/scene-place` |
| Images | `/contribute/photo`, `/contribute/photo/fiction`, `/contribute/photo/fiction/cover`, `/contribute/photo/fiction/hero`, `/contribute/photo/place` |
| Hunts | `/contribute/hunt`, `/contribute/hunt/new`, `/contribute/hunt/confirm`, `/contribute/hunt/[huntId]/review` |
| Admin | `/admin`, `/admin/city/[id]`, `/admin/fiction/[id]`, `/admin/fiction/[id]/improve-photo`, `/admin/place/[id]/improve-photo`, `/admin/scene/[id]` |
| Email | `/admin/emails`, `/admin/emails/new`, `/admin/emails/new/new-content`, `/admin/emails/new/new-content/preview`, `/admin/emails/new/welcome` |

Unlocalized handlers are `/api/mcp/[[...path]]`, `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/api/mcp`. Metadata routes are `/favicon.ico`, `/robots.txt` and `/sitemap.xml`. Next also emits internal `/_not-found` and `/_global-error` entries. MCP has its own authentication in `src/mcp/http.ts`. Only the requested queue is a benchmark target.

### Request path and existing caches

1. [Middleware](middleware.ts) handles canonical host and locale, skips Auth on anonymous public paths and uses Supabase `getClaims()` with a 2.5 s timeout for protected or session-bearing requests. Protected prefixes are profile, settings, admin, both staff queues, contribute, u and auth/update-password. Unauthenticated protected requests redirect to login. The SDK can reuse JWKS or refresh a session.
2. The contributions layout reads `getSession()` and checks staff via the profile use case, which reads profiles and avatar focus concurrently. Admin, archived contributions and hunt layouts use `getSessionUserId()` backed by `getUser()` and their respective role checks. Mutations follow the separate validated identity and permission flow in the [auth reference](docs/reference/edge-auth-and-list-reads.md).
3. The [queue page](app/%5Blocale%5D/%28app%29/contributions/page.tsx) parses status and page. **It ignores kind.** The [query](src/contributions/infrastructure/next/contribution.queries.ts) reads the cookie session and invokes the table use case. The Supabase repository selects contributions with author profiles, requests up to 26 rows for a 25-row page, then resolves labels by entity type in parallel. The top contributors rail streams under Suspense. Later filter changes use a server action.
4. The locale AuthProvider starts a deduplicated bootstrap action after mount. It fetches the authenticated user and profile. The app shell may later load the last city check-in. Next links can automatically prefetch RSC payloads. This explains why secondary calls can vary even on the same URL.
5. React `cache()` deduplicates request-local reads. [Supabase fetch](lib/supabase/fetch.ts) sets no-store and retries transient reads. The table uses the cookie client with RLS here. When a service key is configured, the existing table query uses a tagged 60 s `unstable_cache` path. The anonymous top contributors rail uses a tagged 600 s cache. Writes invalidate paths and tags. Other existing layers include static regeneration for home, scenes and sitemap, hydrated profile state, map data and panel promise maps, Next client navigation and the browser HTTP cache. See the [architecture](docs/reference/architecture.md) and [cache reference](docs/reference/cache.md).

## Dashboard local

Desde `fiktionmaps/`, ejecuta `npm run perf:dashboard` y abre la dirección local indicada. Selecciona ruta, corrida actual, baseline y modo. Solo aparecen baselines completos y validados. Las metas iniciales corresponden a contribuciones.

Para verificar la selección y los percentiles sin conexión, ejecuta `node --test scripts/performance/dashboard-data.test.mjs`.

El detector de disponibilidad todavía depende de la cola de contribuciones. Antes de medir otras pantallas hay que implementar su detector y adaptar el verificador a la ruta.
