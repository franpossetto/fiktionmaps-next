# Edge auth and lean list reads

How FiktionMaps keeps staff/admin/contributor **list and filter** paths fast without opening security holes. Complements [architecture.md](./architecture.md). Agent skill: `.cursor/skills/fiktionmaps-edge-auth-reads/SKILL.md`.

---

## 1. Goal

Pay **identity and role** once at the route edge. Keep **list/read** payloads and round-trips minimal. On **every mutation**, re-validate the user with Auth and re-check permission.

---

## 2. Layers

```
middleware          → refresh session; protect path (logged-in?)
layout (segment)    → getSession + role once (staff / admin / contributor)
page / read action  → lean query; cookie client; RLS; optional hasMore
mutation action     → getUser + permission every time → use case → revalidate
```

| Concern | Where it lives |
|---------|----------------|
| “Is there a session?” | Middleware (+ layout redirect) |
| “Is this user allowed in this area?” | Layout (once per navigation into the segment) |
| “May this JWT see these rows?” | RLS |
| “May this user change this row?” | Mutation: `getUser` + role/ownership use case |

---

## 3. Auth APIs

| API | Cost | Use |
|-----|------|-----|
| `supabase.auth.getSession()` | Local cookie/JWT | Layout gates; light read sessions |
| `supabase.auth.getUser()` / `getSessionUserId()` | Network to Auth | **Mutations**; elevating privilege; anything that must not trust a stale cookie alone |
| `getIsUserStaff` / `getIsUserAdmin` / contributor checks | DB profile read | **Once** in layout for the segment; again on **mutations** that require that role |

`getSessionUserId()` in `lib/auth/auth.service.ts` is implemented with **`getUser()`**. Prefer explicit `getSession()` at layout/read edges when following this doc; do not silently swap mutation paths to `getSession()`.

---

## 4. Security rules (non-negotiable)

1. **Mutations** (insert/update/delete/approve/reject/admin writes, secret or billing side effects): always `getUser()` (or equivalent validated Auth) **and** the same permission checks as today. Layout gate is **not** enough.
2. **RLS** stays enabled on business tables. Skipping a second staff check on a **read** is allowed only when RLS enforces the same visibility.
3. **Service role** (`createServiceClient` / `SUPABASE_SERVICE_ROLE_KEY`):
   - Server-only; never shipped to the client.
   - Call only **after** the request has established an authorized actor (layout gate and/or `getUser` + role in that action).
   - Use for hot cached reads or privileged jobs — not as a substitute for “who is calling.”
4. **Public or peer-visible data** (e.g. another user’s public profile): do not assume “layout was staff.” Re-evaluate viewer vs owner; staff overrides stay explicit.
5. **Cache keys** for user-specific or role-specific data must include what distinguishes viewers (`userId`, role scope, etc.). Do not cache staff-only rows under an anonymous key.

---

## 5. List and filter performance

| Do | Don’t |
|----|--------|
| Lean select / DTO matching the UI | Reuse card-feed enrichment for a table |
| `limit+1` → `hasMore` on hot lists | `count: "exact"` every filter under RLS unless product needs totals and cost is mitigated |
| Light cookie session on read actions | `getUser` + role on every tab change |
| Suspense for rails / secondary stats | Block primary list on top-contributors / catalog counts |
| `loading.tsx` for slow segment navigations | Silent full-page stalls with no feedback |

Reference: staff `/contributions` table (`getStaffTableReadSession`, lean repo, `hasMore`, Suspense right rail).

---

## 6. Worked pattern (staff area)

**Layout**

```ts
const supabase = await createClient()
const { data: { session } } = await supabase.auth.getSession()
if (!session?.user?.id) redirect("/login")
if (!(await getIsUserStaff(session.user.id))) redirect("/map")
```

**Read query / read action**

- `createClient()` from cookies (or service role **after** gate + short `unstable_cache`).
- No second `getIsUserStaff` when RLS already limits rows to staff-visible data.
- Return only fields the list renders.

**Mutation action**

```ts
const { data: { user } } = await supabase.auth.getUser()
// ensure moderator/admin/owner → use case
```

---

## 7. When exact count is OK

- Admin/reporting screens where “total” is required and traffic is low, **or**
- Count is served from **service-role** + short `unstable_cache` (and invalidated with contribution tags on writes).

Otherwise prefer `hasMore` / cursor.

---

## 8. Migration targets (known debt)

Same antipattern family as the old contributions feed:

- `/contributions-archived`
- Admin contributions tab + emails read queries
- Profile contribution preview + full-history heatmap load
- Staff contribution detail helpers still on `getStaffContributionsSession` (`getUser` + staff)
- `/contribute/hunt/*` query-level `getUser` after layout gate

Fix by applying sections 2–6; do not weaken mutation auth while migrating reads.
