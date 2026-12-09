#!/usr/bin/env bash
set -euo pipefail
ref=eqfrxrsstatryaetgerw

run_sql() {
  local label="$1" file="$2" code
  echo "===== ${label}"
  jq -Rs '{query: .}' < "$file" > /tmp/body.json
  code=$(curl -sS -o /tmp/out.json -w '%{http_code}' -X POST \
    "https://api.supabase.com/v1/projects/${ref}/database/query" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H 'Content-Type: application/json' --data @/tmp/body.json)
  echo "HTTP ${code}"
  cat /tmp/out.json
  echo
  case "${code}" in
    2*) ;;
    *) echo "FAILED: ${label}" >&2; exit 1 ;;
  esac
}

printf '%s\n' "select coalesce(origin, '(null)') as origin, count(*) as rows, count(distinct user_id) as users, max(updated_at) as newest from push_subscriptions group by 1 order by rows desc;" > /tmp/p1.sql
run_sql "subscriptions by origin" /tmp/p1.sql

printf '%s\n' "select case when endpoint like '%web.push.apple.com%' then 'apple-web-push' when endpoint like '%fcm.googleapis.com%' then 'fcm' when endpoint like '%mozilla%' then 'mozilla' when endpoint like '%windows.com%' then 'windows' else 'other' end as push_service, count(*) as rows, max(updated_at) as newest from push_subscriptions group by 1 order by rows desc;" > /tmp/p2.sql
run_sql "subscriptions by push service" /tmp/p2.sql

printf '%s\n' "with per as (select user_id, count(*) as rows, count(*) filter (where origin = 'https://www.quiz-space.live') as primary_rows, count(*) filter (where origin is null) as null_rows, max(updated_at) as last_update from push_subscriptions group by user_id) select rows, primary_rows, null_rows, count(*) as users, max(last_update) as newest_update from per group by 1,2,3 order by users desc;" > /tmp/p3.sql
run_sql "per-user row shape" /tmp/p3.sql

printf '%s\n' "select category, title, count(*) as events, max(created_at) as newest from push_notification_events where created_at >= now() - interval '3 days' group by 1,2 order by newest desc limit 12;" > /tmp/p4.sql
run_sql "recent notification events" /tmp/p4.sql

printf '%s\n' "select id, status_code, left(coalesce(content, error_msg, ''), 160) as body, created from net._http_response order by id desc limit 12;" > /tmp/p5.sql
run_sql "recent outbound http" /tmp/p5.sql

printf '%s\n' "select count(*) as total_rows, count(distinct user_id) as total_users from push_subscriptions;" > /tmp/p6.sql
run_sql "totals" /tmp/p6.sql
