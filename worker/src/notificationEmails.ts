import type { Env } from './platform';

const SITE = 'https://www.quiz-space.live';
const FROM = 'Quiz Space <noreply@quiz-space.live>';
export const NEW_QUIZ_WINDOW_MINUTES = 90;
export const WEEKLY_MIN_GAP_DAYS = 6;

function esc(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

/** Branded, RTL, email-safe layout shared by the feature emails. */
export function renderEmail(opts: { icon: string; title: string; body: string; buttonText: string; buttonUrl: string; note?: string }) {
  const btn = (url: string, text: string) => `<a href="${esc(url)}" style="background:#EE8361;color:#14100c;text-decoration:none;font-weight:700;font-size:17px;padding:16px 40px;border-radius:14px;display:inline-block;border:2px solid #EE8361">${esc(text)}</a>`;
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#062c2b;direction:rtl;font-family:Tahoma,'Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#062c2b" style="background:#062c2b;background-image:linear-gradient(160deg,#04201f 0%,#007472 55%,#2AC3BB 120%)"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px">
<tr><td align="center" style="padding:0 0 18px"><img src="${SITE}/brand/quizspace-email-logo.png" width="76" height="76" alt="Quiz Space" style="display:block;border-radius:20px;margin:0 auto 10px"><div style="color:#ffffff;font-size:24px;font-weight:700">Quiz Space</div><div style="color:#bfe9e6;font-size:13px;padding-top:4px">تعلّم أذكى، خطوة بخطوة</div></td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border-radius:24px;overflow:hidden">
<tr><td height="8" bgcolor="#EE8361" style="background:#EE8361;background-image:linear-gradient(90deg,#007472,#2AC3BB,#EE8361);font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td align="center" style="padding:30px 28px 4px"><div style="width:72px;height:72px;line-height:72px;border-radius:36px;background:#e3f4f2;font-size:34px;text-align:center;margin:0 auto">${opts.icon}</div></td></tr>
<tr><td align="center" style="padding:14px 28px 6px"><h1 style="margin:0;font-size:23px;line-height:1.5;color:#0b2b2a">${esc(opts.title)}</h1></td></tr>
<tr><td style="padding:6px 32px 22px;text-align:center;font-size:15px;line-height:2;color:#33504e">${opts.body}</td></tr>
<tr><td align="center" style="padding:6px 28px 26px">${btn(opts.buttonUrl, opts.buttonText)}</td></tr>
<tr><td style="padding:0 28px 24px;text-align:center;font-size:12px;line-height:1.9;color:#6b8583">${opts.note || ''}</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:18px 10px 0;font-size:12px;line-height:1.8;color:#bfe9e6">بتوصلك الرسالة دي لأن إشعارات البريد مفعّلة في حسابك.<br>تقدر توقفها من <a href="${SITE}/#/dashboard/settings?tab=settings" style="color:#ffffff;text-decoration:underline">إعدادات الإشعارات</a>.</td></tr>
</table></td></tr></table></body></html>`;
}

async function rest(env: Env, path: string, init: RequestInit = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY as string;
  return fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

async function sendViaResend(env: Env, to: string, subject: string, html: string) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject, html }),
  });
  if (!response.ok) throw new Error(`Resend ${response.status}`);
}

/** Claims the (user, kind, ref) slot first so a retry or overlapping cron never sends twice. */
async function claim(env: Env, userId: string, kind: string, refId: string) {
  const response = await rest(env, 'notification_email_log', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId, kind, ref_id: refId }),
  });
  if (response.status === 409) return false;
  if (!response.ok) throw new Error(`Supabase ${response.status}`);
  return true;
}

async function release(env: Env, userId: string, kind: string, refId: string) {
  await rest(env, `notification_email_log?user_id=eq.${encodeURIComponent(userId)}&kind=eq.${kind}&ref_id=eq.${encodeURIComponent(refId)}`, { method: 'DELETE' });
}

type UserRow = { uid: string; email?: string | null; name?: string | null };

async function loadUsers(env: Env, ids: string[]) {
  if (!ids.length) return new Map<string, UserRow>();
  const rows = await (await rest(env, `users?select=uid,email,name&uid=in.(${ids.map(encodeURIComponent).join(',')})`)).json() as UserRow[];
  return new Map(rows.map(row => [row.uid, row]));
}

/** Email-alerts default to on; only an explicit false opts out. */
async function emailAlertsEnabled(env: Env, ids: string[]) {
  const rows = await (await rest(env, `user_notification_preferences?select=user_id,email_alerts&user_id=in.(${ids.map(encodeURIComponent).join(',')})`)).json() as Array<{ user_id: string; email_alerts: boolean }>;
  const off = new Set(rows.filter(row => row.email_alerts === false).map(row => row.user_id));
  return (id: string) => !off.has(id);
}

export async function sendNewQuizEmails(env: Env, now = Date.now()): Promise<number> {
  const since = new Date(now - NEW_QUIZ_WINDOW_MINUTES * 60_000).toISOString();
  const quizzes = await (await rest(env, `quizzes?select=id,title,creator_id&created_at=gte.${encodeURIComponent(since)}&classroom_id=is.null&limit=50`)).json() as Array<{ id: string; title: string; creator_id: string }>;
  if (!quizzes.length) return 0;
  const ids = [...new Set(quizzes.map(q => q.creator_id))];
  const [users, allowed] = await Promise.all([loadUsers(env, ids), emailAlertsEnabled(env, ids)]);
  let sent = 0;
  for (const quiz of quizzes) {
    const user = users.get(quiz.creator_id);
    if (!user?.email || !allowed(quiz.creator_id)) continue;
    if (!(await claim(env, quiz.creator_id, 'new_quiz', quiz.id))) continue;
    try {
      const html = renderEmail({
        icon: '🎉',
        title: 'اختبارك اتنشر',
        body: `اختبار <b>${esc(quiz.title || '')}</b> بقى جاهز دلوقتي. شاركه مع طلابك أو أصحابك وتابع النتائج.`,
        buttonText: 'افتح الاختبار',
        buttonUrl: `${SITE}/#/quiz/${encodeURIComponent(quiz.id)}`,
      });
      await sendViaResend(env, user.email, 'اختبارك اتنشر على Quiz Space', html);
      sent += 1;
    } catch (error) {
      await release(env, quiz.creator_id, 'new_quiz', quiz.id);
      console.error('New quiz email failed', error);
    }
  }
  return sent;
}

export async function sendWeeklyReports(env: Env, now = Date.now()): Promise<number> {
  const opted = await (await rest(env, 'user_notification_preferences?select=user_id&weekly_reports=eq.true&limit=500')).json() as Array<{ user_id: string }>;
  if (!opted.length) return 0;
  const ids = opted.map(row => row.user_id);
  const gapSince = new Date(now - WEEKLY_MIN_GAP_DAYS * 86_400_000).toISOString();
  const recent = await (await rest(env, `notification_email_log?select=user_id&kind=eq.weekly_report&sent_at=gte.${encodeURIComponent(gapSince)}&user_id=in.(${ids.map(encodeURIComponent).join(',')})`)).json() as Array<{ user_id: string }>;
  const skip = new Set(recent.map(row => row.user_id));
  const todo = ids.filter(id => !skip.has(id));
  if (!todo.length) return 0;
  const users = await loadUsers(env, todo);
  const weekStart = new Date(now - 7 * 86_400_000).toISOString();
  const weekKey = new Date(now).toISOString().slice(0, 10);
  let sent = 0;
  for (const id of todo) {
    const user = users.get(id);
    if (!user?.email) continue;
    if (!(await claim(env, id, 'weekly_report', weekKey))) continue;
    try {
      const mine = await (await rest(env, `quizzes?select=id&creator_id=eq.${encodeURIComponent(id)}&created_at=gte.${encodeURIComponent(weekStart)}&limit=200`)).json() as unknown[];
      const html = renderEmail({
        icon: '📊',
        title: 'تقريرك الأسبوعي',
        body: mine.length
          ? `الأسبوع ده نشرت <b>${mine.length}</b> ${mine.length === 1 ? 'اختبار' : 'اختبارات'} جديدة. كمّل على نفس الحماس.`
          : 'الأسبوع ده ما نشرتش اختبارات جديدة. جرّب تولّد اختبار جديد في دقايق.',
        buttonText: 'افتح Quiz Space',
        buttonUrl: SITE,
      });
      await sendViaResend(env, user.email, 'تقريرك الأسبوعي من Quiz Space', html);
      sent += 1;
    } catch (error) {
      await release(env, id, 'weekly_report', weekKey);
      console.error('Weekly report failed', error);
    }
  }
  return sent;
}

/** Cron entry. Does nothing until the Resend key and service role are configured. */
export async function sendNotificationEmails(env: Env): Promise<void> {
  if (!env.RESEND_API_KEY || !env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_URL.includes('placeholder')) return;
  await sendNewQuizEmails(env);
  await sendWeeklyReports(env);
}
