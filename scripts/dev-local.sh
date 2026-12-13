#!/bin/sh
# Run the app against the LOCAL Supabase (Docker), whatever .env.local points to.
# Values already in the environment win over .env files in Next.js, so these override them.
set -e
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
[ -n "$API_URL" ] || { echo "Local Supabase is not running: npx supabase start" >&2; exit 1; }
export NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"
exec npx next dev --turbopack -p "${PORT:-3001}"
