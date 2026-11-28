import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as webpushModule from 'npm:web-push';
// npm:web-push is CommonJS: depending on the Deno build the API is on `default` or on the namespace itself.
// deno-lint-ignore no-explicit-any
const webpush: any = (webpushModule as any).default ?? webpushModule;

// Called by the Postgres trigger on public.notifications (via pg_net).
// Auth: shared secret header, not a user JWT.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function safeUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.length > 2048) return '/';
  return value;
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  // Public: the app asks the server which VAPID public key to subscribe with,
  // so the subscription key can never differ from the key used to send.
  if (req.method === 'GET') {
    return new Response(JSON.stringify({ publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '' }), {
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const expected = Deno.env.get('PUSH_DISPATCH_SECRET') ?? '';
  const got = req.headers.get('x-push-dispatch-secret') ?? '';
  if (!expected || got !== expected) return json({ error: 'unauthorized' }, 401);

  try {
    const { notification_id, diag } = await req.json();
    if (diag === true) {
      const { count } = await createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
        .from('push_subscriptions').select('id', { count: 'exact', head: true });
      return json({ ok: true, vapidPublicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? null, hasPrivateKey: Boolean(Deno.env.get('VAPID_PRIVATE_KEY')), vapidSubject: Deno.env.get('VAPID_SUBJECT') ?? null, subscriptions: count ?? 0 });
    }
    if (typeof notification_id !== 'string' || !notification_id) return json({ error: 'notification_id required' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: n, error } = await admin.from('notifications').select('id,user_id,type,title,body,link').eq('id', notification_id).maybeSingle();
    if (error) throw error;
    if (!n || !n.user_id) { console.warn('dispatch: notification not found or not targeted', notification_id); return json({ sent: 0, reason: 'no targeted notification' }); }

    const { data: subs, error: subErr } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', n.user_id);
    if (subErr) throw subErr;
    if (!subs?.length) { console.warn('dispatch: user has no push_subscriptions', n.user_id); return json({ sent: 0, reason: 'no subscriptions for user', user_id: n.user_id }); }

    webpush.setVapidDetails(
      Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@quiz-space.live',
      Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
      Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
    );
    const payload = JSON.stringify({
      title: String(n.title ?? 'QuizSpace').slice(0, 120),
      body: String(n.body ?? '').slice(0, 400),
      url: safeUrl(n.link),
      category: n.type ?? 'info',
      tag: `${n.type ?? 'info'}-${n.id}`,
    });

    const failures: { status?: number; body?: string }[] = [];
    let sent = 0;
    const expired: string[] = [];
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410) expired.push(s.id);
        console.warn('dispatch: push failed', code ?? String(e), (e as { body?: string })?.body ?? '');
        failures.push({ status: code, body: String((e as { body?: string })?.body ?? e).slice(0, 200) });
      }
    }
    if (expired.length) await admin.from('push_subscriptions').delete().in('id', expired);
    console.log('dispatch result', JSON.stringify({ user: n.user_id, subs: subs.length, sent, failures }));
    return json({ sent, removed: expired.length, subscriptions: subs.length, failures });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
