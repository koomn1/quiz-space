#!/usr/bin/env bash
set -euo pipefail
ref=eqfrxrsstatryaetgerw
dir="$(cd "$(dirname "$0")" && pwd)"
mode="${MODE:-read}"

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
    *)
      echo "FAILED: ${label}" >&2
      exit 1
      ;;
  esac
}

if [ "${mode}" = "apply" ]; then
  esc=$(printf '%s' "${CRON_SECRET}" | sed "s/'/''/g")
  jq -Rsr --arg s "$esc" 'split("__SECRET__") | join($s)' < "$dir/secret.sql" > /tmp/secret_filled.sql
  run_sql "extensions before" "$dir/apply/00_versions.sql"
  run_sql "create pg_cron" "$dir/apply/01_pgcron.sql"
  run_sql "create pg_net" "$dir/apply/02_pgnet.sql"
  run_sql "extensions after" "$dir/apply/00_versions.sql"
  run_sql "store cron secret in vault" /tmp/secret_filled.sql
  run_sql "create private schema" "$dir/apply/03_schema.sql"
  run_sql "create caller function" "$dir/apply/04_function.sql"
  run_sql "revoke public execute" "$dir/apply/05_revoke.sql"
  run_sql "unschedule old job" "$dir/apply/06_unschedule.sql"
  run_sql "schedule job" "$dir/apply/07_schedule.sql"
fi

run_sql "cron jobs" "$dir/apply/08_jobs.sql"
run_sql "next 14:00 Cairo" "$dir/apply/09_next.sql"
run_sql "scheduler" "$dir/apply/10_scheduler.sql"
run_sql "skip reasons" "$dir/apply/11_diag.sql"

if [ "${mode}" != "read" ]; then
  run_sql "fire once by hand" "$dir/fire.sql"
  sleep 20
  run_sql "function response" "$dir/response.sql"
fi
