import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push';

// Called by the Postgres trigger on public.notifications (via pg_net).
// Auth: shared secret header, not a user JWT.
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function safeUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.length > 2048) return '/';
  return value;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const expected = Deno.env.get('PUSH_DISPATCH_SECRET') ?? '';
  const got = req.headers.get('x-push-dispatch-secret') ?? '';
  if (!expected || got !== expected) return json({ error: 'unauthorized' }, 401);

  try {
    const { notification_id } = await req.json();
    if (typeof notification_id !== 'string' || !notification_id) return json({ error: 'notification_id required' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: n, error } = await admin.from('notifications').select('id,user_id,type,title,body,link').eq('id', notification_id).maybeSingle();
    if (error) throw error;
    if (!n || !n.user_id) return json({ sent: 0, reason: 'no targeted notification' });

    const { data: subs, error: subErr } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').eq('user_id', n.user_id);
    if (subErr) throw subErr;
    if (!subs?.length) return json({ sent: 0, reason: 'no subscriptions' });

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

    let sent = 0;
    const expired: string[] = [];
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number })?.statusCode;
        if (code === 404 || code === 410) expired.push(s.id);
        console.warn('push failed', code ?? String(e));
      }
    }
    if (expired.length) await admin.from('push_subscriptions').delete().in('id', expired);
    return json({ sent, removed: expired.length });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
