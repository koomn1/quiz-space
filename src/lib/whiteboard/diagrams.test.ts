import { describe, expect, it } from 'vitest';
import { diagramGlyph, glyphsInText, primPath, primTip, resolveDiagramGlyph } from './diagrams';

describe('drawn board diagrams', () => {
  it('picks a diagram from the model keyword, then from the catalog name', () => {
    expect(resolveDiagramGlyph('mobile-phone', 'phone')).toBe('phone');
    expect(resolveDiagramGlyph('electric-plug', 'plug')).toBe('plug');
    expect(resolveDiagramGlyph('battery', undefined)).toBe('battery');
    expect(resolveDiagramGlyph('light-bulb', 'idea')).toBe('bulb');
    expect(resolveDiagramGlyph('resistor', 'ohm')).toBe('resistor');
  });

  it('draws Arabic keywords, so an Arabic lesson does not fall through to a placeholder', () => {
    expect(['leaf', 'tree', 'sun']).toContain(resolveDiagramGlyph(undefined, 'البناء الضوئي'));
    expect(resolveDiagramGlyph('نبته', undefined)).toBe('leaf');
    expect(resolveDiagramGlyph(undefined, 'دورة الماء')).toBe('drop');
    expect(resolveDiagramGlyph(undefined, 'الدورة الدموية في جسم الإنسان')).toBe('heart');
    expect(['drop', 'cloud']).toContain(resolveDiagramGlyph(undefined, 'التبخر والتكثف'));
    expect(resolveDiagramGlyph(undefined, 'جمع الكسور المتشابهة')).toBe('ruler');
  });

  it('does not fall back to the same lamp for every unmatched illustration', () => {
    const a = resolveDiagramGlyph('something-not-in-the-catalog', undefined, undefined, 'n1');
    const b = resolveDiagramGlyph('another-unknown-thing', undefined, undefined, 'n2');
    expect(a).not.toBe('bulb');
    expect(b).not.toBe('bulb');
    expect(diagramGlyph(a).parts.length).toBeGreaterThan(0);
    // the mark is stable for one node, so a lesson does not reshuffle between reads
    expect(resolveDiagramGlyph('something-not-in-the-catalog', undefined, undefined, 'n1')).toBe(a);
  });

  it('keeps the bulb for an actual lamp or idea', () => {
    expect(resolveDiagramGlyph('light-bulb', 'idea')).toBe('bulb');
    expect(resolveDiagramGlyph(undefined, 'فكرة')).toBe('bulb');
  });

  it('draws every diagram from primitives only (no picture files)', () => {
    for (const name of ['phone', 'plug', 'bulb', 'battery', 'magnet', 'book', 'clock', 'drop', 'sun', 'cloud', 'tree', 'flask', 'ruler', 'laptop', 'person', 'house', 'car', 'gear', 'check', 'cross', 'question', 'wave', 'star', 'graph', 'scale', 'leaf', 'heart']) {
      const glyph = diagramGlyph(name);
      expect(glyph.parts.length).toBeGreaterThan(0);
      for (const part of glyph.parts) {
        expect(primPath(part)).toMatch(/^M /);
        const tip = primTip(part, 0.5);
        expect(Number.isFinite(tip.x)).toBe(true);
        expect(Number.isFinite(tip.y)).toBe(true);
      }
    }
  });

  it('draws an unmatched illustration from the lesson subject instead of a fixed mark', () => {
    const family = glyphsInText('البناء الضوئي: النبتة تصنع طعامها باستخدام ضوء الشمس والماء');
    expect(family.length).toBeGreaterThan(0);
    const a = resolveDiagramGlyph('1F4A1', undefined, undefined, 'n6', family);
    expect(family).toContain(a);
    expect(a).not.toBe('bulb');
  });
});
