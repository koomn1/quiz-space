import { describe, expect, it } from 'vitest';
import {
  AD_INTERVAL_STAGES,
  adDue,
  highestClearedOf,
  ladderComplete,
  nextStageAfter,
  stageUnlocked,
  STAGE_COUNT,
} from './secretWordRules';

// The rules are constants and plain functions, so the web game and a Flutter
// port apply the same ones and a change is one number.

describe('the ladder', () => {
  it('opens stage one to everybody and locks the rest until the one before is cleared', () => {
    expect(stageUnlocked(1, 0)).toBe(true);
    expect(stageUnlocked(2, 0)).toBe(false);
    expect(stageUnlocked(2, 1)).toBe(true);
    expect(stageUnlocked(7, 6)).toBe(true);
    expect(stageUnlocked(9, 6)).toBe(false);
    // A cleared stage stays open for a replay.
    expect(stageUnlocked(3, 6)).toBe(true);
    expect(stageUnlocked(0, 6)).toBe(false);
    expect(stageUnlocked(STAGE_COUNT + 1, STAGE_COUNT)).toBe(false);
  });

  it('opens the stage after the highest cleared one, and stops at the last', () => {
    expect(nextStageAfter(0)).toBe(1);
    expect(nextStageAfter(4)).toBe(5);
    expect(nextStageAfter(STAGE_COUNT)).toBe(STAGE_COUNT);
    expect(highestClearedOf([1, 5, 3])).toBe(5);
    expect(ladderComplete(STAGE_COUNT)).toBe(true);
    expect(ladderComplete(STAGE_COUNT - 1)).toBe(false);
  });

  it('owes an ad every three cleared stages, never before', () => {
    expect(AD_INTERVAL_STAGES).toBe(3);
    expect(adDue(0)).toBe(false);
    expect(adDue(2)).toBe(false);
    expect(adDue(3)).toBe(true);
    expect(adDue(4)).toBe(true);
  });
});
