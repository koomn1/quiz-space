import { describe, expect, it } from 'vitest';
import { COSMO_BUSY_TEXT, COSMO_GENERIC_TEXT, cosmoErrorMessage, isProviderDiagnostic } from './cosmoErrors';

describe('cosmoErrorMessage', () => {
  it('replaces a provider diagnostic with a clean Arabic line', () => {
    expect(cosmoErrorMessage(new Error('xkiro cohere/command-a-plus failed (429)'), true)).toBe(COSMO_BUSY_TEXT);
    expect(cosmoErrorMessage(new Error('inception mercury-3 failed (502)'), true)).toBe(COSMO_BUSY_TEXT);
    expect(cosmoErrorMessage(new Error('xkiro cohere/command-a-plus failed (429)'), false)).not.toContain('xkiro');
  });

  it('never shows a provider name, a model name or a status code', () => {
    const shown = cosmoErrorMessage(new Error('xkiro cohere/command-a-plus failed (429)'), true);
    expect(shown).not.toMatch(/xkiro|cohere|429|failed/i);
  });

  it('keeps a real message the app wrote itself, such as the daily limit', () => {
    const limit = 'وصلت للحد اليومي لطلبات كوزمو (120 طلب في اليوم).';
    expect(cosmoErrorMessage(new Error(limit), true)).toBe(limit);
  });

  it('falls back to the generic line for an empty failure', () => {
    expect(cosmoErrorMessage(new Error('empty'), true)).toBe(COSMO_GENERIC_TEXT);
    expect(cosmoErrorMessage(null, true)).toBe(COSMO_GENERIC_TEXT);
  });

  it('recognises a diagnostic', () => {
    expect(isProviderDiagnostic('xkiro cohere/command-a-plus failed (429)')).toBe(true);
    expect(isProviderDiagnostic('وصلت للحد اليومي')).toBe(false);
  });
});
