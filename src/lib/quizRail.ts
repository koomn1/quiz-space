/**
 * Scroll maths for the home-page quiz rail. Kept out of the component so the RTL handling can be
 * tested without a DOM: the rail is the same list read in two directions.
 */

export interface RailScrollState {
  /** Distance travelled from the first card, always positive. */
  position: number;
  /** Furthest the track can travel. */
  max: number;
}

/**
 * Chrome and Firefox report a negative scrollLeft in a right-to-left track, so the magnitude is the
 * one reading that means the same thing in both directions.
 */
export function railScrollState(scrollLeft: number, scrollWidth: number, clientWidth: number): RailScrollState {
  return {
    position: Math.abs(scrollLeft),
    max: Math.max(0, scrollWidth - clientWidth),
  };
}

/** Whether an arrow at that edge has anywhere to go. The slack absorbs sub-pixel rounding. */
export function railCanScroll(state: RailScrollState, edge: 'start' | 'end'): boolean {
  const slack = 2;
  return edge === 'start' ? state.position > slack : state.position < state.max - slack;
}

/** One arrow press moves a whole card plus the gap after it. */
export function railStep(cardWidth: number, gap: number): number {
  if (!Number.isFinite(cardWidth) || cardWidth <= 0) return 0;
  return cardWidth + (Number.isFinite(gap) && gap > 0 ? gap : 0);
}

/** Which way the track has to move for "the next cards": negative in a right-to-left track. */
export function railDirectionSign(rtl: boolean, direction: 1 | -1): number {
  return (rtl ? -1 : 1) * direction;
}
