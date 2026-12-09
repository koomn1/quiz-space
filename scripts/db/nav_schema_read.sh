#!/usr/bin/env bash
set -euo pipefail
ref=eqfrxrsstatryaetgerw
jq -Rs '{query: .}' > /tmp/body.json <<'SQL'
select table_name, string_agg(column_name, ',' order by ordinal_position) as cols
from information_schema.columns
where table_schema='public'
  and table_name in ('completions','quizzes','community_posts','classroom_messages','classroom_members','classroom_announcements','classroom_assignments','classroom_submissions','reward_store_items','user_reward_badges','seasons','premium_requests','users','bookmarks')
group by 1 order by 1;
SQL
code=$(curl -sS -o /tmp/out.json -w '%{http_code}' -X POST \
  "https://api.supabase.com/v1/projects/${ref}/database/query" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H 'Content-Type: application/json' --data @/tmp/body.json)
echo "HTTP ${code}"
cat /tmp/out.json
echo
