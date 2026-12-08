import { describe, expect, it } from 'vitest';
import { detectQuizIntent, parseToolCall, runCosmoTool } from './cosmoTools';

describe('cosmo tool calls', () => {
  it('accepts only a whole, whitelisted tool block', () => {
    expect(parseToolCall('<tool_call>{"name":"open_page","args":{"page":"explore"}}</tool_call>')).toEqual({ name: 'open_page', args: { page: 'explore' } });
    expect(parseToolCall('هذا رد عادي')).toBeNull();
    expect(parseToolCall('مقدمة <tool_call>{"name":"open_page","args":{}}</tool_call>')).toBeNull();
    expect(parseToolCall('<tool_call>{"name":"generate_quiz","args":{"topic":"x"}}</tool_call>')).toEqual({ name: 'generate_quiz', args: { topic: 'x' } });
    expect(parseToolCall('<tool_call>{"name":"drop_table","args":{}}</tool_call>')).toBeNull();
    expect(parseToolCall('<tool_call>not json</tool_call>')).toBeNull();
  });
  it('rejects bad arguments and guests without running anything', async () => {
    const ctx = { env: {} as never, request: new Request('https://x.test'), userId: 'u1', isGuest: false };
    expect((await runCosmoTool({ name: 'open_page', args: { page: 'admin' } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'open_quiz', args: { id: "1' or 1=1" } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'summarize_text', args: { text: '' } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'search_my_quizzes', args: { query: 'x' } }, { ...ctx, isGuest: true })).ok).toBe(false);
    expect((await runCosmoTool({ name: 'generate_quiz', args: { topic: '' } }, ctx)).ok).toBe(false);
    const gen = await runCosmoTool({ name: 'generate_quiz', args: { topic: 'الخلية', amount: 9999, difficulty: 'x', mode: 'extract' } }, ctx);
    expect(gen.action).toEqual({ type: 'generate_quiz', topic: 'الخلية', amount: 500, difficulty: 'متوسط', mode: 'extract' });
    const nav = await runCosmoTool({ name: 'open_page', args: { page: 'explore' } }, ctx);
    expect(nav.action).toEqual({ type: 'navigate', page: 'explore' });
  });
  it('detects a clear quiz-generation request without firing on ordinary chat', () => {
    expect(detectQuizIntent('اعملي اختبار من الملف ده')).toMatchObject({ amount: 0, difficulty: 'متوسط', mode: 'generate' });
    expect(detectQuizIntent('اعمل 20 سؤال صعب عن الخلية')).toMatchObject({ amount: 20, difficulty: 'صعب' });
    expect(detectQuizIntent('استخرج الأسئلة من الملف كما هي')).toMatchObject({ mode: 'extract' });
    expect(detectQuizIntent('افتح لي صفحة المتصدرين')).toBeNull();
    expect(detectQuizIntent('اشرح لي الأسئلة دي')).toBeNull();
    expect(detectQuizIntent('ازاي أذاكر بسرعة؟')).toBeNull();
  });
  it('create_file returns a validated file action and rejects empty or guest requests', async () => {
    const ctx = { env: {} as never, request: new Request('https://x.test'), userId: 'u1', isGuest: false };
    expect(parseToolCall('<tool_call>{"name":"create_file","args":{"title":"t","content":"c"}}</tool_call>')?.name).toBe('create_file');
    const ok = await runCosmoTool({ name: 'create_file', args: { format: 'pdf', title: 'ملخص الخلية', content: '# الخلية\n- النواة' } }, ctx);
    expect(ok.action).toEqual({ type: 'file', format: 'pdf', title: 'ملخص الخلية', content: '# الخلية\n- النواة' });
    expect((await runCosmoTool({ name: 'create_file', args: { format: 'exe', title: 'x', content: 'y' } }, ctx)).action).toMatchObject({ format: 'pdf' });
    expect((await runCosmoTool({ name: 'create_file', args: { format: 'pdf', title: '', content: 'y' } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'create_file', args: { format: 'pdf', title: 'x', content: 'y'.repeat(40_001) } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'create_file', args: { format: 'pdf', title: 'x', content: 'y' } }, { ...ctx, isGuest: true })).ok).toBe(false);
  });
});

import { detectFileIntent } from './cosmoTools';
describe('detectFileIntent', () => {
  it('fires for a request to produce a file, not for reading an attached one', () => {
    expect(detectFileIntent('لخصلي مادة الأحياء عن الخلية ومكوناتها في ملف PDF')).toBe(true);
    expect(detectFileIntent('اعملي ملف txt فيه قائمة مذاكرة')).toBe(true);
    expect(detectFileIntent('لخص من الملف المرفق pdf')).toBe(false);
    expect(detectFileIntent('اشرح لي الخلية')).toBe(false);
  });
});
