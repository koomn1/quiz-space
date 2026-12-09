import { describe, expect, it } from 'vitest';
import { decideGuide, markGuideShown, readGuideState, writeGuideState, EMPTY_GUIDE_STATE, type TabGuide } from './appGuide';

const guides: Record<string, TabGuide> = {
  create: {
    name: { ar: 'إنشاء', en: 'Create' },
    steps: [{ title: { ar: 'أ', en: 'a' }, body: { ar: 'ب', en: 'b' } }],
    updates: [{ id: 'u1', title: { ar: 'ج', en: 'c' }, body: { ar: 'د', en: 'd' } }],
  },
};

describe('app guide', () => {
  it('shows the intro on the first visit and nothing on the second', () => {
    const first = decideGuide('create', EMPTY_GUIDE_STATE, guides);
    expect(first?.kind).toBe('intro');
    const after = markGuideShown('create', first!, EMPTY_GUIDE_STATE, guides);
    expect(decideGuide('create', after, guides)).toBeNull();
  });

  it('does not announce an update to someone who just got the intro that covers it', () => {
    const first = decideGuide('create', EMPTY_GUIDE_STATE, guides)!;
    const after = markGuideShown('create', first, EMPTY_GUIDE_STATE, guides);
    expect(after.updates).toContain('u1');
  });

  it('announces a new update once to someone who already saw the intro', () => {
    const state = { intro: ['create'], updates: [] };
    const mode = decideGuide('create', state, guides);
    expect(mode?.kind).toBe('update');
    const after = markGuideShown('create', mode!, state, guides);
    expect(decideGuide('create', after, guides)).toBeNull();
  });

  it('says nothing on a tab with no guide', () => {
    expect(decideGuide('aichat', EMPTY_GUIDE_STATE, guides)).toBeNull();
  });

  it('keeps each account separate and survives corrupt storage', () => {
    const store: Record<string, string> = {};
    const storage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    writeGuideState(storage, 'a', { intro: ['create'], updates: [] });
    expect(readGuideState(storage, 'a').intro).toEqual(['create']);
    expect(readGuideState(storage, 'b').intro).toEqual([]);
    store['quizspace_app_guide:c'] = '{not json';
    expect(readGuideState(storage, 'c')).toEqual({ intro: [], updates: [] });
  });
});
