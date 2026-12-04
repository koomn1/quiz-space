import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderEmail, sendNewQuizEmails } from './notificationEmails';

const env: any = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', RESEND_API_KEY: 'r' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockFetch(emailAlerts: boolean | null) {
  const sent: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('api.resend.com')) { sent.push(JSON.parse(String(init?.body)).to[0]); return json({ id: '1' }); }
    if (url.includes('/quizzes?')) return json([{ id: 'q1', title: 'اختبار <b>', creator_id: 'u1' }]);
    if (url.includes('/users?')) return json([{ uid: 'u1', email: 'a@b.c' }]);
    if (url.includes('user_notification_preferences')) return json(emailAlerts === null ? [] : [{ user_id: 'u1', email_alerts: emailAlerts }]);
    if (url.includes('notification_email_log')) return json({}, 201);
    return json([]);
  }));
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

describe('notification emails', () => {
  it('sends to the creator when email alerts are on or unset', async () => {
    const sent = mockFetch(null);
    expect(await sendNewQuizEmails(env)).toBe(1);
    expect(sent).toEqual(['a@b.c']);
  });
  it('does not send when the user opted out', async () => {
    const sent = mockFetch(false);
    expect(await sendNewQuizEmails(env)).toBe(0);
    expect(sent).toEqual([]);
  });
  it('escapes titles and keeps the orange button', () => {
    const html = renderEmail({ icon: 'x', title: '<t>', body: 'b', buttonText: 'go', buttonUrl: 'https://x' });
    expect(html).toContain('&lt;t&gt;');
    expect(html).toContain('background:#EE8361;color:#14100c');
    expect(html).toContain('dir="rtl"');
  });
});
