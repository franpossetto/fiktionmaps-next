#!/bin/bash
# Run from the app checkout with optional Playwright and Chromium installed.
# Copy source only. Never source the project's .env files.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
work=$(mktemp -d)
cleanup() {
  if [ -n "${server:-}" ]; then kill "$server" 2>/dev/null || true; fi
  if [ -n "${fixture:-}" ]; then kill "$fixture" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
files=(app components context data hooks i18n lib messages src supabase next.config.ts middleware.ts
  postcss.config.mjs package.json tsconfig.json tailwind.config.ts)
if [ "${1:-}" = "--baseline" ]; then
  git -C .. archive 3c39a8b:fiktionmaps "${files[@]}" | tar -xf - -C "$work"
else
  cp -R "${files[@]}" "$work/"
fi
ln -s "$root/node_modules" "$work/node_modules"
cd "$work"
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:47631 NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture
export NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$root/scripts/auth/fonts.cjs" NEXT_TELEMETRY_DISABLED=1
export NEXT_PUBLIC_SITE_URL=https://example.test
unset SUPABASE_SERVICE_ROLE_KEY VERCEL_ENV
# Observe committed provider state and cookie adapter calls in this copy only.
sed -i.bak 's|{children}$|{children}<output hidden id="session">{JSON.stringify({ email: user?.email, isAuthReady, isLoading, isAdmin, isStaffModerator, isContributor, needsOnboarding })}</output>|' context/auth-context.tsx
sed -i.bak 's/getAll() {/getAll() { console.log("trace:server-read")/;s/setAll(cookiesToSet) {/setAll(cookiesToSet) { console.log("trace:server-write")/' lib/supabase/server.ts
sed -i.bak 's/getAll() {/getAll() { console.log("trace:edge-read")/;s/const claimsResult =/console.log("trace:claims", pathname); const claimsResult =/' middleware.ts
node "$root/scripts/auth/login-fixture.mjs" &
fixture=$!
sleep 1
kill -0 "$fixture"
node_modules/.bin/next build --webpack
node_modules/.bin/next start -H 127.0.0.1 -p 47632 >server.log 2>&1 &
server=$!
sleep 1
kill -0 "$server"
if [ "${1:-}" = "--refresh" ]; then
  node "$root/scripts/auth/refresh.mjs"
  exit
fi
if [ "${1:-}" = "--logout" ]; then
  node "$root/scripts/auth/logout.mjs"
  exit
fi
node "$root/scripts/auth/login.mjs" "$@" || { tail -30 server.log; exit 1; }
