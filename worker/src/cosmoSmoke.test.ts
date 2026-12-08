/**
 * Cosmo smoke test: one call per tool, the way the model would call it, through the real code paths. Run this after
 * any change to the tools, the edit loop or the file storage: `npx vitest run worker/src/cosmoSmoke.test.ts` from the
 * repo root. It needs no credentials and no network; the model and storage are the only things faked.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const replies: string[] = [];
vi.mock('./providerChain', () => ({ generateWithProviderChain: vi.fn(async () => ({ text: replies.shift() ?? 'تم', provider: 'smoke', model: 'smoke' })) }));

import { runCosmoTool, runCosmoEditLoop } from './cosmoTools';

const env = {
  SUPABASE_URL: 'https://smoke.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  SUPABASE_ANON_KEY: 'anon',
  TAVILY_API_KEY: '',
} as any;
const ctx = (attachment?: { data: string; mimeType: string; name: string }) => ({
  env,
  request: new Request('https://worker.example/api/ai/chat', { headers: { Authorization: 'Bearer smoke' } }),
  userId: 'smoke-user',
  isGuest: false,
  ...(attachment ? { attachment } : {}),
});
const fixture = (name: string, mimeType = '') => ({ data: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64'), mimeType, name });
const call = (name: string, args: unknown) => `<tool_call>${JSON.stringify({ name, args })}</tool_call>`;

beforeEach(() => {
  replies.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('/object/sign/')) return new Response(JSON.stringify({ signedURL: '/object/sign/b/p?token=t' }));
    if (u.includes('/object/list/')) return new Response(JSON.stringify([]));
    if (u.includes('/bucket')) return new Response('{}');
    if (u.includes('/rest/v1/ai_performance_logs')) return new Response('[]', { status: 200, headers: { 'content-range': '0-0/0' } });
    if (u.includes('/rest/v1/quizzes')) return new Response(JSON.stringify([{ id: 'q1', title: 'اختبار', category: 'عام' }]));
    if (init?.method === 'POST') return new Response('{}');
    return new Response('{}');
  }));
});

describe('cosmo smoke: one request per tool', () => {
  it('create_file returns a CSV file action with the model\'s content', async () => {
    const out = await runCosmoTool({ name: 'create_file', args: { format: 'csv', title: 'درجات', content: 'الاسم,الدرجة\nأحمد,10' } }, ctx());
    expect(out.ok).toBe(true);
    expect(out.action).toMatchObject({ type: 'file', format: 'csv', title: 'درجات' });
  });

  it('read_file reads an attached Word file and names its paragraphs', async () => {
    const out = await runCosmoTool({ name: 'read_file', args: {} }, ctx(fixture('sample.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')));
    expect(out.ok).toBe(true);
    expect(out.result).toContain('تقرير المشروع');
  });

  it('edit_docx makes a new Word file and returns its one-hour link', async () => {
    replies.push(call('read_file', {}), call('edit_docx', { replacements: [{ find: '5000', replace: '7500' }] }), 'عدّلت الملف');
    const out = await runCosmoEditLoop(env, [{ role: 'system', content: 's' }], ctx(fixture('sample.docx', '')), {});
    expect(out.action).toMatchObject({ type: 'file', format: 'docx' });
    expect(out.text).toContain('https://smoke.supabase.co/storage/v1/object/sign/');
  });

  it('edit_xlsx makes a new Excel file', async () => {
    replies.push(call('read_file', {}), call('edit_xlsx', { sheet: 'المبيعات', cells: [{ ref: 'B2', value: 9 }] }), 'عدّلت الشيت');
    const out = await runCosmoEditLoop(env, [{ role: 'system', content: 's' }], ctx(fixture('sample.xlsx', '')), {});
    expect(out.action).toMatchObject({ type: 'file', format: 'xlsx' });
  });

  it('a failed edit never becomes a file and says so', async () => {
    replies.push(call('read_file', {}), call('edit_docx', { replacements: [{ find: 'not in the file', replace: 'x' }] }), 'تم إنشاء الملف المعدّل');
    const out = await runCosmoEditLoop(env, [{ role: 'system', content: 's' }], ctx(fixture('sample.docx', '')), {});
    expect(out.action).toBeUndefined();
    expect(out.text).toMatch(/مفيش ملف جديد/);
  });

  it('open_page and summarize_text answer without a file', async () => {
    const page = await runCosmoTool({ name: 'open_page', args: { page: 'explore' } }, ctx());
    expect(page.action).toMatchObject({ type: 'navigate', page: 'explore' });
    const summary = await runCosmoTool({ name: 'summarize_text', args: { text: 'نص طويل '.repeat(50) } }, ctx());
    expect(summary.ok).toBe(true);
  });

  it('web_search without a key fails honestly instead of pretending to search', async () => {
    const out = await runCosmoTool({ name: 'web_search', args: { query: 'أخبار' } }, ctx());
    expect(out.ok).toBe(false);
    expect(out.result).toContain('غير مفعّل');
  });

  it('create_file refuses a format it cannot build', async () => {
    const out = await runCosmoTool({ name: 'create_file', args: { format: 'pptx', title: 'x', content: 'y' } }, ctx());
    expect(out.ok).toBe(false);
    expect(out.action).toBeUndefined();
  });

  it('the wrong edit tool for the attached file is refused, not guessed at', async () => {
    const out = await runCosmoTool({ name: 'edit_xlsx', args: { sheet: 'x', cells: [{ ref: 'A1', value: 1 }] } }, ctx(fixture('sample.docx', '')));
    expect(out.ok).toBe(false);
    expect(out.result).toContain('ليس Excel');
  });

  it('an edit before read_file is refused by the server', async () => {
    const out = await runCosmoTool({ name: 'edit_docx', args: { replacements: [{ find: '5000', replace: '1' }] } }, ctx(fixture('sample.docx', '')));
    expect(out.ok).toBe(false);
    expect(out.result).toContain('read_file');
  });

  it('a guest cannot use the tools at all', async () => {
    const out = await runCosmoTool({ name: 'create_file', args: { format: 'txt', title: 'x', content: 'y' } }, { ...ctx(), isGuest: true });
    expect(out.ok).toBe(false);
  });
});
