import { describe, expect, it } from 'vitest';
import { colorForWord, WORD_COLORS } from './secretWordColors';
import { SECRET_WORD_STAGES } from './secretWordStages';

// A colour is a link between the board and the word list, so two words on one
// board must never share one: that would say they belong together.

describe('the word colours', () => {
  it('has a colour for the fullest stage', () => {
    const fullest = Math.max(...SECRET_WORD_STAGES.map((stage) => stage.words.length));
    expect(fullest).toBeGreaterThan(0);
    expect(WORD_COLORS.length).toBeGreaterThanOrEqual(fullest);
  });

  it('gives every word on every stage its own colour', () => {
    for (const stage of SECRET_WORD_STAGES) {
      const lines = stage.words.map((_, index) => colorForWord(index).line);
      const strokes = stage.words.map((_, index) => colorForWord(index).stroke);
      expect(new Set(lines).size, `stage ${stage.id} repeats a colour`).toBe(stage.words.length);
      expect(new Set(strokes).size, `stage ${stage.id} repeats a stroke`).toBe(stage.words.length);
    }
  });

  it('never hands out the site teal', () => {
    // The site's own light is #2AC3BB, hue 174. Nothing in the palette sits within
    // 18 degrees of it, so a marked word never reads as the board's light.
    for (const colour of WORD_COLORS) {
      const match = colour.line.match(/hsl\((\d+)/);
      expect(match).toBeTruthy();
      const hue = Number(match![1]);
      expect(Math.abs(((hue - 174 + 540) % 360) - 180)).toBeGreaterThan(18);
    }
  });

  it('keeps a word on the same colour whatever the index does', () => {
    expect(colorForWord(0)).toBe(colorForWord(WORD_COLORS.length));
    expect(colorForWord(-4)).toBe(colorForWord(0));
    expect(colorForWord(2.7)).toBe(colorForWord(2));
  });
});
