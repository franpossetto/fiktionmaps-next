---
name: fiktionmaps-edge-auth-reads
description: >-
  Authorizes once at the route edge and keeps list/read paths lean for FiktionMaps
  (getSession vs getUser, RLS, hasMore, Suspense rails, no repeated staff checks on
  reads). Use when adding or changing layouts, server actions, queries, staff/admin
  lists, profile feeds, pagination, or when fixing slow navigation/filter loads.
  Complements fiktionmaps-architecture; never weakens mutation auth.
---

# Edge auth + lean list reads

Canonical detail: `fiktionmaps/docs/reference/edge-auth-and-list-reads.md`.

## Principle

**Authorize once at the edge. Read only what the UI needs. Re-verify hard on every mutation.**

Performance shortcuts must not remove identity or permission checks where writes happen.

## Auth matrix (security)

| Layer | Allowed | Required |
|-------|---------|----------|
| Middleware | Session refresh / protected path | Presence of auth for gated routes |
| Layout (staff/admin/contributor area) | Cookie `getSession()` + **one** role check | Redirect if missing/unauthorized |
| List/read query or **read** server action under that layout | Cookie Supabase client; **no** `getUser()`; **no** second role check if RLS covers the rows | RLS policies must deny unauthorized rows |
| **Mutation** action (create/update/delete/approve/reject/admin write) | `auth.getUser()` every time + permission check (role / ownership) as today | Never trust layout or `getSession` alone for writes |
| `createServiceClient()` (service role) | Only **after** app proved identity+role in this request; server-only | Never in client bundles; never skip the gate “because service role” |

### `getSession` vs `getUser`

- **`getSession()`** — local JWT from cookies. OK for **layout gates** and **read paths** after middleware refresh.
- **`getUser()`** — network validation with Auth. **Required on mutations** and any action that changes data or secrets.

Do not replace mutation `getUser()` with `getSession()` for speed.

### RLS

- App layout gate = UX + coarse deny.
- RLS = mandatory backstop for reads (and writes).
- Skipping a second `getIsUserStaff` on a **read** is OK only when RLS already restricts the same data.
- If a table is readable by any authenticated user under RLS, the layout role gate is what keeps the **page** staff-only — keep the layout check.

### Service role

- Bypasses RLS → treat as root.
- Pattern: gate with session/role → then optional service-role read + short `unstable_cache` for hot lists.
- Without `SUPABASE_SERVICE_ROLE_KEY`, fall back to cookie client + RLS (slower, still correct).

## List / filter reads

1. **Lean DTO** — columns the UI shows. No card enrichment (covers, pending images, video) on tables.
2. **Pagination** — prefer `limit+1` → `hasMore`. Avoid `count: "exact"` on hot paths (especially with RLS).
3. **Repeated filter/page** — server action or query with **light session** (cookie client); do not call `getUser` + role again.
4. **Non-critical UI** — Suspense (right rail, secondary stats). Do not block the primary list.
5. **Route `loading.tsx`** — for navigations that still wait on the segment.

Reference implementation: `/contributions` table (`getStaffTableReadSession`, `hasMore`, Suspense rail).

## Checklist (new or touched list/read)

- [ ] Layout gates role once (`getSession` + role), not `getUser`, unless there is a documented exception
- [ ] Read path does not repeat `getUser` + role when RLS covers it
- [ ] Mutations still use `getUser` + permission checks
- [ ] List query is lean for the UI surface
- [ ] No exact count unless product requires “page X of Y” and cost is accepted / cached via service role
- [ ] Secondary data not on the critical path (Suspense or deferred)
- [ ] Service role only post-gate, server-only

## Anti-patterns

- Layout `getUser` + page/action `getUser` + `getIsUserStaff` again for the same read
- Exact count on every tab/filter under RLS
- Reusing a heavy feed/enrichment repo for a slim table
- Blocking TTFB on top-contributors / catalog counts
- Using service role or skipping role checks on **writes**
- Trusting `getSession` alone for approve/reject/admin mutations

## When unsure

Mutations and anything security-sensitive → **`getUser` + explicit permission**. Optimize reads first.