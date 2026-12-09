#!/usr/bin/env bash
set -euo pipefail
ref=eqfrxrsstatryaetgerw
sql_file="${1:-supabase/migrations/20261209210000_nav_unread_dots.sql}"

run() {
  local label="$1" query="$2" code
  echo "===== ${label}"
  printf '%s' "$query" | jq -Rs '{query: .}' > /tmp/body.json
  code=$(curl -sS -o /tmp/out.json -w '%{http_code}' -X POST \
    "https://api.supabase.com/v1/projects/${ref}/database/query" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H 'Content-Type: application/json' --data @/tmp/body.json)
  echo "HTTP ${code}"
  head -c 800 /tmp/out.json; echo
  case "${code}" in 2*) ;; *) echo "FAILED: ${label}" >&2; exit 1;; esac
}

run "apply migration" "$(cat "$sql_file")"
run "table + functions" "select (select count(*) from information_schema.tables where table_schema='public' and table_name='nav_seen_state') as table_exists, (select count(*) from information_schema.routines where routine_schema='public' and routine_name in ('mark_nav_seen','get_nav_unread')) as functions;"
run "signal sanity" "select
 (select max(c.created_at) from public.completions c join public.quizzes q on q.id=c.quiz_id where q.creator_id='ec7d1f35-cbd2-42cd-bebd-6a0813554822' and coalesce(c.taker_id,'')<>'ec7d1f35-cbd2-42cd-bebd-6a0813554822') as my_quizzes,
 (select max(p.created_at) from public.community_posts p where coalesce(p.author_id,'')<>'ec7d1f35-cbd2-42cd-bebd-6a0813554822') as community,
 (select max(i.created_at) from public.reward_store_items i where i.is_active) as store,
 (select max(b.earned_at) from public.user_reward_badges b where b.user_id='ec7d1f35-cbd2-42cd-bebd-6a0813554822') as achievements,
 (select max(s.start_date::timestamptz) from public.seasons s where s.is_active) as leaderboard;"
