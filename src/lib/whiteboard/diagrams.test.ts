import { describe, expect, it } from 'vitest';
import { diagramGlyph, primPath, primTip, resolveDiagramGlyph } from './diagrams';

describe('drawn board diagrams', () => {
  it('picks a diagram from the model keyword, then from the catalog name', () => {
    expect(resolveDiagramGlyph('mobile-phone', 'phone')).toBe('phone');
    expect(resolveDiagramGlyph('electric-plug', 'plug')).toBe('plug');
    expect(resolveDiagramGlyph('battery', undefined)).toBe('battery');
    expect(resolveDiagramGlyph('light-bulb', 'idea')).toBe('bulb');
    expect(resolveDiagramGlyph('resistor', 'ohm')).toBe('resistor');
  });

  it('falls back to a drawn bulb rather than an unknown picture', () => {
    const glyph = resolveDiagramGlyph('something-not-in-the-catalog', undefined);
    expect(glyph).toBe('bulb');
    expect(diagramGlyph(glyph).parts.length).toBeGreaterThan(2);
  });

  it('draws every diagram from primitives only (no picture files)', () => {
    for (const name of ['phone', 'plug', 'bulb', 'battery', 'magnet', 'book', 'clock', 'drop', 'sun', 'cloud', 'tree', 'flask', 'ruler', 'laptop', 'person', 'house', 'car', 'gear', 'check', 'cross', 'question', 'wave', 'star', 'graph', 'scale']) {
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
});
