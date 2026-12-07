import { describe, expect, it } from 'vitest';
import { loadSavedLessons, relayoutStoredLesson, saveReviewedLesson, validateAiLesson } from './lessonDrafts';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const raw = (over: object = {}) => ({ schema_version: 1, id: 'x1', title: 'T', lang: 'ar', metadata: { status: 'reviewed', source: 'manual' },
  steps: [{ id: 's', narration: 'شرح', nodes: [{ id: 'n', type: 'text', x: 10, y: 10, text: 'a', color: 'ink' }] }], ...over });

describe('lesson drafts', () => {
  it('forces AI output to an unreviewed ai draft even if the model claims otherwise', () => {
    const r = validateAiLesson(raw(), 'm');
    expect(r.ok).toBe(true);
    expect(r.lesson!.metadata).toMatchObject({ source: 'ai', status: 'draft', model: 'm' });
  });
  it('rejects non-object and broken AI output', () => {
    expect(validateAiLesson('nope').ok).toBe(false);
    expect(validateAiLesson(raw({ steps: [{ id: 's', narration: 'x', nodes: [{ id: 'n', type: 'iframe', x: 1, y: 1 }] }] })).ok).toBe(false);
  });
  it('gives every AI draft a fresh id so the player never shows a stale board', () => {
    const a = validateAiLesson(raw(), 'm').lesson!;
    const b = validateAiLesson(raw(), 'm').lesson!;
    expect(a.id).not.toBe('x1');
    expect(a.id).not.toBe(b.id);
  });
  it('saves reviewed lessons locally, de-duplicated, and ignores corrupt storage', () => {
    const st = memory();
    const lesson = validateAiLesson(raw()).lesson!;
    saveReviewedLesson(lesson, st);
    saveReviewedLesson(lesson, st);
    const saved = loadSavedLessons(st);
    expect(saved).toHaveLength(1);
    expect(saved[0].metadata.status).toBe('reviewed');
    st.setItem('quizspace.whiteboard.lessons.v1', '{bad');
    expect(loadSavedLessons(st)).toEqual([]);
  });

  it('re-lays a lesson saved under older rules so layout fixes apply to it', () => {
    const saved = {
      schema_version: 1 as const, id: 'ai-old', title: 'قديم', lang: 'ar' as const,
      canvas: { width: 1280, height: 720 },
      steps: [{ id: 's1', narration: 'شرح', nodes: [
        { id: 'h', type: 'text' as const, x: 640, y: 110, text: 'خلاصة', fontSize: 60, color: 'primary' as const, align: 'center' as const },
        { id: 'a', type: 'text' as const, x: 180, y: 320, text: 'التيار المستمر', fontSize: 60, color: 'ink' as const, align: 'start' as const },
      ] }],
      metadata: { source: 'ai' as const, status: 'reviewed' as const, createdAt: '2026-12-01T00:00:00Z' },
    };
    const store = { getItem: (k: string) => (k.includes('deleted') ? '[]' : JSON.stringify([saved])), setItem: () => {}, removeItem: () => {} };
    const [lesson] = loadSavedLessons(store as unknown as Storage);
    const body = lesson.steps[0].nodes.find(n => n.id === 'a')!;
    expect(body.x).toBeGreaterThan(500);
  });

  it('lays a lesson out the same way a second time (layout runs on content, not on its own output)', () => {
    const once = validateAiLesson(raw({ steps: [{ id: 's', narration: 'شرح', nodes: [
      { id: 'h', type: 'text', x: 640, y: 110, text: 'خلاصة', fontSize: 60, color: 'primary', align: 'center' },
      { id: 'a', type: 'text', x: 180, y: 320, text: 'التيار المستمر', fontSize: 60, color: 'ink', align: 'start' },
    ] }] }));
    expect(once.ok).toBe(true);
    const first = once.lesson!;
    const second = relayoutStoredLesson(first);
    const pick = (l: typeof first) => l.steps[0].nodes.map(n => [n.id, Math.round(n.x), Math.round(n.y), Math.round(n.fontSize ?? 0)]);
    expect(pick(second)).toEqual(pick(first));
  });

  it('keeps the saved size of a lesson saved before layout ran on read, and only moves it', () => {
    const saved = {
      schema_version: 1 as const, id: 'ai-legacy', title: 'قديم', lang: 'ar' as const,
      canvas: { width: 1280, height: 720 },
      steps: [{ id: 's1', narration: 'شرح', nodes: [
        { id: 'h', type: 'text' as const, x: 640, y: 110, text: 'خلاصة', fontSize: 40, color: 'primary' as const, align: 'center' as const },
        { id: 'a', type: 'text' as const, x: 180, y: 320, text: 'النبتة تصنع طعامها', fontSize: 32, color: 'ink' as const, align: 'start' as const },
        { id: 'b', type: 'text' as const, x: 180, y: 380, text: 'باستخدام ضوء الشمس', fontSize: 32, color: 'ink' as const, align: 'start' as const },
      ] }],
      metadata: { source: 'ai' as const, status: 'reviewed' as const, createdAt: '2026-12-01T00:00:00Z' },
    };
    const store = { getItem: () => JSON.stringify([saved]), setItem: () => {}, removeItem: () => {} };
    const [lesson] = loadSavedLessons(store as unknown as Storage);
    const a = lesson.steps[0].nodes.find(n => n.id === 'a')!;
    expect(a.fontSize).toBe(32);
    expect(lesson.steps[0].nodes.every(n => n.fontSize === (n.id === 'h' ? 40 : 32))).toBe(true);
    expect(a.x).toBeGreaterThan(500);
    expect(lesson.steps[0].nodes.some(n => n.raw)).toBe(false);
    const again = relayoutStoredLesson(lesson);
    const pick = (l: typeof lesson) => l.steps[0].nodes.map(n => [n.id, Math.round(n.x), Math.round(n.y), n.fontSize]);
    expect(pick(again)).toEqual(pick(lesson));
  });
});
