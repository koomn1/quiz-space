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

printf '%s\n' "select coalesce(origin, '(null)') as origin, count(*) as rows, count(distinct user_id) as users from push_subscriptions group by 1 order by rows desc;" > /tmp/a1.sql
run_sql "before" /tmp/a1.sql

printf '%s\n' "delete from push_subscriptions where origin is null returning id;" > /tmp/a2.sql
run_sql "delete null-origin rows" /tmp/a2.sql

printf '%s\n' "select coalesce(origin, '(null)') as origin, count(*) as rows, count(distinct user_id) as users from push_subscriptions group by 1 order by rows desc;" > /tmp/a3.sql
run_sql "after" /tmp/a3.sql

printf '%s\n' "insert into public.notifications (user_id, type, title, body, link) select user_id, 'system', 'اختبار الإشعارات', 'لو وصلك الإشعار ده، يبقى الإشعارات شغالة على الموبايل. مفيش حاجة محتاجة تتعمل.', '/#/dashboard/notifications' from push_subscriptions group by user_id order by count(*) desc limit 1 returning id, user_id, title;" > /tmp/a4.sql
run_sql "test notification" /tmp/a4.sql

sleep 15

printf '%s\n' "select id, status_code, left(coalesce(content, error_msg, ''), 300) as body, created from net._http_response order by id desc limit 4;" > /tmp/a5.sql
run_sql "dispatch result" /tmp/a5.sql
