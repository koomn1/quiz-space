import { describe, expect, it } from 'vitest';
import { railCanScroll, railDirectionSign, railScrollState, railStep } from './quizRail';

describe('quiz rail scroll maths', () => {
  it('reads a right-to-left track the same way as a left-to-right one', () => {
    expect(railScrollState(0, 900, 300)).toEqual({ position: 0, max: 600 });
    expect(railScrollState(-600, 900, 300)).toEqual({ position: 600, max: 600 });
  });

  it('never reports a negative range when the cards already fit', () => {
    expect(railScrollState(0, 280, 300).max).toBe(0);
  });

  it('disables each arrow at its own edge', () => {
    const start = railScrollState(0, 900, 300);
    expect(railCanScroll(start, 'start')).toBe(false);
    expect(railCanScroll(start, 'end')).toBe(true);

    const end = railScrollState(-600, 900, 300);
    expect(railCanScroll(end, 'start')).toBe(true);
    expect(railCanScroll(end, 'end')).toBe(false);
  });

  it('ignores sub-pixel rounding at the edges', () => {
    const almostEnd = railScrollState(-599.4, 900, 300);
    expect(railCanScroll(almostEnd, 'end')).toBe(false);
  });

  it('steps a card plus the gap, and falls back to nothing when the card is unmeasurable', () => {
    expect(railStep(200, 16)).toBe(216);
    expect(railStep(200, Number.NaN)).toBe(200);
    expect(railStep(0, 16)).toBe(0);
  });

  it('points the scroll the other way in a right-to-left track', () => {
    expect(railDirectionSign(false, 1)).toBe(1);
    expect(railDirectionSign(true, 1)).toBe(-1);
    expect(railDirectionSign(true, -1)).toBe(1);
  });
});
