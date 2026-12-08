import { describe, expect, it } from 'vitest';
import { validateAiLesson } from './lessonDrafts';

const lesson = (nodes: unknown[]) => ({
  schema_version: 1,
  title: 'الحضارة المصرية القديمة',
  lang: 'ar',
  metadata: { source: 'ai', status: 'draft' },
  steps: [{ id: 's1', title: 'الأهرامات', narration: 'بُنِيَت الأهرامات حِجارةً.', nodes }],
});

const heading = { id: 'n1', type: 'text', x: 640, y: 100, text: 'الأهرامات', fontSize: 60, color: 'primary', align: 'center' };
const line = { id: 'n2', type: 'text', x: 1200, y: 220, text: 'مقابر الفراعنة', fontSize: 30, color: 'ink', align: 'start' };
const body = { id: 'n3', type: 'text', x: 1200, y: 268, text: 'بناها عمال مهرة', fontSize: 30, color: 'ink', align: 'start' };

describe('a drawing the writer made', () => {
  // The writer draws with SVG path data, exactly as the prompt's example shows, and has no x/y for it.
  it('keeps a path that carries only path data', () => {
    const path = { id: 'd1', type: 'path', d: 'M 250 180 L 110 560 L 390 560 Z', color: 'ink' };
    const checked = validateAiLesson(lesson([heading, line, body, path]), undefined, { generated: true });
    expect(checked.errors).toEqual([]);
    expect(checked.ok).toBe(true);
    const nodes = checked.lesson!.steps[0].nodes;
    expect(nodes.some(n => n.type === 'path' && n.d?.includes('M 250 180'))).toBe(true);
  });

  it('still rejects a path with no usable path data', () => {
    const path = { id: 'd1', type: 'path', d: '', color: 'ink' };
    const checked = validateAiLesson(lesson([heading, line, body, path]), undefined, { generated: true });
    expect(checked.ok).toBe(false);
  });
});
