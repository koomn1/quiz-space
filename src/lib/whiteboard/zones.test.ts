import { describe, expect, it } from 'vitest';
import { assignStepGlyphs, layoutLesson, ZONE_TEXT } from './layout';
import { glyphObject } from './diagrams';
import type { WhiteboardLesson } from './lessonSchema';

const head = (text: string) => ({ id: `h${Math.random()}`, type: 'text' as const, text, x: 640, y: 120, align: 'center' as const, fontSize: 120 });
const body = (id: string, text: string) => ({ id, type: 'text' as const, text, x: 1180, y: 320, align: 'start' as const, fontSize: 60 });
const sticker = (id: string, name: string) => ({ id, type: 'sticker' as const, name, keyword: name, x: 200, y: 400, w: 200, h: 200 });

const lesson = (steps: any[]): WhiteboardLesson => ({
  schema_version: 1, id: 'z', title: 'دورة الماء في الطبيعة', lang: 'ar', subject: 'water',
  steps: steps.map((s, i) => ({ id: `s${i + 1}`, narration: 'شرح', ...s })),
} as unknown as WhiteboardLesson);

describe('drawing never crosses the text column', () => {
  it('wraps a long body line inside the text zone instead of running under the drawing', () => {
    const long = 'البخار يصعد إلى أعلى ويتكثف على شكل قطرات صغيرة تتجمع معًا لتكوّن السحاب الذي يعود مطرًا إلى الأرض من جديد';
    const out = layoutLesson(lesson([
      { nodes: [head('دورة الماء'), body('b1', long), sticker('d1', 'sun')] },
    ]), { generated: true, stamp: false });
    const texts = out.lesson.steps[0].nodes.filter(n => n.type === 'text') as any[];
    const bodyNodes = texts.filter(t => t.align !== 'center');
    expect(bodyNodes.length).toBeGreaterThan(1);
    // Every body line sits inside the text column, so nothing can reach the drawing.
    for (const n of bodyNodes) expect(n.x).toBeLessThanOrEqual(ZONE_TEXT.right);
    expect(texts.some(t => (t.text ?? '') === long)).toBe(false);
  });
});

describe('one object per lesson, whatever its variant', () => {
  it('treats a cloud with rain as the same object as a cloud', () => {
    expect(glyphObject('cloud-with-rain')).toBe('cloud');
    expect(glyphObject('clouds')).toBe('cloud');
    expect(glyphObject('sunny')).toBe('sun');
    expect(glyphObject('sunrise')).not.toBe('sun');
  });

  it('never draws a second cloud variant in one lesson', () => {
    const out = assignStepGlyphs(lesson([
      { nodes: [head('السحاب'), body('b1', 'السحاب يتكون من قطرات ماء'), sticker('d1', 'cloud')] },
      { nodes: [head('المطر'), body('b2', 'المطر ينزل من السحاب'), sticker('d2', 'cloud-with-rain')] },
    ]), []);
    const drawn = out.steps.flatMap(s => s.nodes.filter(n => n.type === 'sticker' || n.type === 'icon')).map(n => glyphObject((n as any).name));
    expect(new Set(drawn).size).toBe(drawn.length);
  });
});

describe('a text-only step measures to the board', () => {
  it('wraps a long body line instead of running off the board edge', () => {
    const long = 'الشمس تسخن ماء البحر والبحيرات فيصعد البخار إلى السماء ويتكثف على شكل قطرات صغيرة تتجمع معًا لتكوّن السحاب الذي يعود مطرًا إلى الأرض من جديد ثم تتكرر الدورة بلا توقف';
    const out = layoutLesson(lesson([
      { nodes: [head('مراجعة الدورة'), body('b1', long)] },
    ]), { generated: true, stamp: false });
    const texts = out.lesson.steps[0].nodes.filter(n => n.type === 'text') as any[];
    const bodyNodes = texts.filter(t => t.align !== 'center');
    expect(bodyNodes.length).toBeGreaterThan(1);
    for (const n of bodyNodes) expect(n.x).toBeLessThanOrEqual(ZONE_TEXT.right);
    expect(texts.some(t => (t.text ?? '') === long)).toBe(false);
  });
});
