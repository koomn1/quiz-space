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

printf '%s\n' "select distinct jsonb_object_keys(to_jsonb(s)) as col from push_subscriptions s order by 1;" > /tmp/c0.sql
run_sql "columns" /tmp/c0.sql

printf '%s\n' "select s.user_id, u.email, count(*) as rows, string_agg(distinct coalesce(to_jsonb(s)->>'service', to_jsonb(s)->>'provider', to_jsonb(s)->>'platform', '?'), ',') as services, max(to_jsonb(s)->>'created_at') as newest from push_subscriptions s left join auth.users u on u.id::text = s.user_id group by 1, 2 order by rows desc;" > /tmp/c1.sql
run_sql "subscriptions per user" /tmp/c1.sql

printf '%s\n' "select id, user_id, type, title, created from public.notifications order by created desc limit 5;" > /tmp/c2.sql
run_sql "recent notifications" /tmp/c2.sql

printf '%s\n' "select id, status_code, left(coalesce(content, error_msg, ''), 300) as body, created from net._http_response order by id desc limit 5;" > /tmp/c3.sql
run_sql "recent dispatch responses" /tmp/c3.sql
