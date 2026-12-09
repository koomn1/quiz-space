import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Mirrors the native-uat-<run> releases on GitHub into public.app_releases so each one gets a stored
// sequence number and the rule's default state. The source of truth is GitHub's public tag list, so the
// caller sends nothing and cannot register anything GitHub does not show. Idempotent and throttled.

const REPO = 'koomn1/quiz-space';
const API = `https://api.github.com/repos/${REPO}`;
const MIN_INTERVAL_MS = 60_000;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
};

let lastRunAt = 0;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

async function gh(path: string) {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'QuizSpace-Release-Sync',
  };
  const token = Deno.env.get('GITHUB_RELEASE_READ_TOKEN');
  if (token) headers.Authorization = `Bearer ${token}`;
  return await fetch(`${API}${path}`, { headers });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST' && req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);

  const now = Date.now();
  if (now - lastRunAt < MIN_INTERVAL_MS) return json({ registered: 0, throttled: true });
  lastRunAt = now;

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: known, error: knownError } = await admin.from('app_releases').select('run');
    if (knownError) throw knownError;
    const have = new Set((known ?? []).map((row: { run: number }) => row.run));

    const refsResponse = await gh('/git/matching-refs/tags/native-uat-');
    if (!refsResponse.ok) throw new Error(`github_refs_${refsResponse.status}`);
    const refs = (await refsResponse.json()) as Array<{ ref: string }>;
    const runs = refs
      .map((entry) => /^refs\/tags\/native-uat-(\d+)$/.exec(entry.ref)?.[1])
      .filter((value): value is string => Boolean(value))
      .map((value) => Number(value))
      .filter((run) => !have.has(run))
      .sort((a, b) => a - b);

    let registered = 0;
    const skipped: number[] = [];
    // Ascending, so a batch lands in release order and the sequence follows it.
    for (const run of runs) {
      const releaseResponse = await gh(`/releases/tags/native-uat-${run}`);
      if (!releaseResponse.ok) { skipped.push(run); continue; }
      const release = await releaseResponse.json();
      if (release.draft) { skipped.push(run); continue; }
      const assets = (release.assets ?? []) as Array<{ name: string; browser_download_url: string }>;
      const apk = assets.find((asset) => asset.name === `quizspace-native-uat-${run}.apk`)?.browser_download_url;
      const checksum = assets.find((asset) => asset.name === `quizspace-native-uat-${run}.apk.sha256`)?.browser_download_url;
      // A release without both files cannot be installed, so it is not offered and takes no sequence slot.
      if (!apk || !checksum) { skipped.push(run); continue; }
      const { error } = await admin.rpc('register_native_release', {
        p_run: run,
        p_tag: `native-uat-${run}`,
        p_apk_url: apk,
        p_checksum_url: checksum,
        p_release_url: release.html_url ?? '',
        p_released_at: release.published_at ?? null,
      });
      if (error) throw error;
      registered += 1;
    }
    return json({ registered, skipped });
  } catch (error) {
    lastRunAt = 0;
    console.error('sync-native-releases failed', error instanceof Error ? error.message : error);
    return json({ error: 'sync_failed' }, 502);
  }
});
