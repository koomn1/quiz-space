import { describe, expect, it } from 'vitest';
import { parseToolCall, runCosmoTool } from './cosmoTools';

describe('cosmo tool calls', () => {
  it('accepts only a whole, whitelisted tool block', () => {
    expect(parseToolCall('<tool_call>{"name":"open_page","args":{"page":"explore"}}</tool_call>')).toEqual({ name: 'open_page', args: { page: 'explore' } });
    expect(parseToolCall('هذا رد عادي')).toBeNull();
    expect(parseToolCall('مقدمة <tool_call>{"name":"open_page","args":{}}</tool_call>')).toBeNull();
    expect(parseToolCall('<tool_call>{"name":"generate_quiz","args":{}}</tool_call>')).toBeNull();
    expect(parseToolCall('<tool_call>not json</tool_call>')).toBeNull();
  });
  it('rejects bad arguments and guests without running anything', async () => {
    const ctx = { env: {} as never, request: new Request('https://x.test'), userId: 'u1', isGuest: false };
    expect((await runCosmoTool({ name: 'open_page', args: { page: 'admin' } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'open_quiz', args: { id: "1' or 1=1" } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'summarize_text', args: { text: '' } }, ctx)).ok).toBe(false);
    expect((await runCosmoTool({ name: 'search_my_quizzes', args: { query: 'x' } }, { ...ctx, isGuest: true })).ok).toBe(false);
    const nav = await runCosmoTool({ name: 'open_page', args: { page: 'explore' } }, ctx);
    expect(nav.action).toEqual({ type: 'navigate', page: 'explore' });
  });
});
