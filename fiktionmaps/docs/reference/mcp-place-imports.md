# MCP: researched place import

## Flow and tools

The assistant researches on the web and sends a fully formed place. Import does
not publish: the place stays `pending` and inactive, with an `mcp` contribution
for review in `/contributions`.

- `preview_fiction_places({ fictionSlug, places })`: up to 20 places for one
  published fiction. Read-only. Geocodes `locationQuery` (Mapbox, then Google on
  failure). A place is importable only when coordinates are within 500 m and are
  not `0,0`. A pending or approved place of that fiction within 100 m is a
  duplicate. A rejected place does not block the point. Another fiction within
  100 m, or a point more than 100 km from an existing city center, is a warning.
- `import_fiction_places({ fictionSlug, places })`: confirmed places. Verifies
  again. Requires admin. The SQL function transactionally saves the city if
  missing, location, Street View, pending place, and contribution. If any of
  that fails, nothing is kept. The photo does not block the response: with
  `imageUrl`, the result has `image: "pending"` and AVIF encode (xs/sm/lg/xl,
  effort 9) runs afterward via `after()` with `maxDuration = 300`. Without a
  URL, `image: "none"`.
- `attach_place_image({ fictionSlug, placeSlug, imageUrl })`: retry or replace
  the photo of an existing place (including pending). Place slugs are unique per
  fiction, not globally. Same download and background encode; returns
  `image: "pending"`.

- `repair_image({ fictionSlug, placeSlug?, role?, imageUrl? })`: admin only.
  Finds the original image again and rebuilds every variant from it, replacing
  the current ones (`cover` 4 variants, `banner` 2, place `avatar` 4). A fiction
  takes its original poster (cover) and backdrop (banner) from TMDB (`original` size; if that download fails, the import size is used and the result says `tmdb-fallback`) through the id in
  `fiction_external_ids`, or uses `imageUrl` with `role`. A place needs
  `imageUrl` because its original is not stored. Download and validation run in
  the request (a bad image is a per-target `error`); encoding runs after the
  response and returns `queued`.

Image download is https only, no private hosts, with redirect and 10 MB caps,
and a short side of at least 800 px. If background work fails, the place has no
image; check later with `get_place` or retry with `attach_place_image`.

The location provider is whichever answered (`mapbox` or `google`). Names cap
at 80 characters. Street View heading is >= 0 and < 360.

## Persistence

Migration `083` is required. It creates pending `import_fiction_place` and
allows `origin = 'mcp'`.

A newly created city stays public even if the place is later rejected: cities
have no draft state. Re-importing a pending place returns `skipped` and does
not create another contribution.

## Automated checks

```sh
npx --no-install tsc --noEmit --incremental false
npx --yes --package tsx@4.23.15 tsx scripts/verify-place-import.ts
npx --yes --package tsx@4.23.15 tsx scripts/verify-catalog-mcp.ts
```

Apply `083` in Supabase before a real import. The script does not run the
migration.
