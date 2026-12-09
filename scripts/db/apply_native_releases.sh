#!/usr/bin/env bash
set -euo pipefail
ref=eqfrxrsstatryaetgerw

run() {
  local label="$1" query="$2" code
  echo "===== ${label}"
  printf '%s' "$query" | jq -Rs '{query: .}' > /tmp/body.json
  code=$(curl -sS -o /tmp/out.json -w '%{http_code}' -X POST \
    "https://api.supabase.com/v1/projects/${ref}/database/query" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H 'Content-Type: application/json' --data @/tmp/body.json)
  echo "HTTP ${code}"
  head -c 1200 /tmp/out.json; echo
  case "${code}" in 2*) ;; *) echo "FAILED: ${label}" >&2; exit 1;; esac
}

run "apply migration" "$(cat supabase/migrations/20261209190000_native_app_releases.sql)"
run "1 releases" "select run, seq, mandatory from public.app_releases order by run;"
run "2 audit" "select count(*) as audit_rows, min(source) as source, bool_and(new_mandatory = false) as all_optional from public.app_release_audit;"
run "3 objects" "select (select count(*) from information_schema.tables where table_schema='public' and table_name in ('app_releases','app_release_audit')) as tables, (select count(*) from information_schema.routines where routine_schema='public' and routine_name in ('set_native_release_mandatory','register_native_release','list_native_release_audit')) as functions;"
