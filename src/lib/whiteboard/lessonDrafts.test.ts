import { describe, expect, it } from 'vitest';
import { loadSavedLessons, saveReviewedLesson, validateAiLesson } from './lessonDrafts';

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
});
