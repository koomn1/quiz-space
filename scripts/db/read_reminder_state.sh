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

printf '%s\n' "select jobid, jobname, schedule, active from cron.job order by jobid;" > /tmp/q1.sql
run_sql "cron jobs" /tmp/q1.sql

printf '%s\n' "select jobid, runid, status, return_message, start_time, end_time from cron.job_run_details where start_time >= '2026-12-09 00:00:00+00' order by start_time;" > /tmp/q2.sql
run_sql "cron runs today" /tmp/q2.sql

printf '%s\n' "select id, status_code, error_msg, left(content, 400) as content, created from net._http_response where created >= '2026-12-09 00:00:00+00' order by id desc limit 6;" > /tmp/q3.sql
run_sql "http responses today" /tmp/q3.sql

printf '%s\n' "select coalesce((select string_agg(distinct backend_type, ', ') from pg_stat_activity where backend_type ilike '%cron%'), 'none') as cron_backends, now() at time zone 'Africa/Cairo' as now_cairo;" > /tmp/q4.sql
run_sql "scheduler" /tmp/q4.sql
