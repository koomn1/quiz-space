import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearGameEngineStorage,
  determineSpinOutcome,
  generateMemoryCards,
  getDailyGameAllowance,
  recordGamePlay,
} from './miniGamesEngine';

describe('miniGamesEngine', () => {
  beforeEach(() => {
    clearGameEngineStorage();
  });

  describe('Daily Game Allowance and Recording', () => {
    it('returns default daily allowance of 3 plays for word_matrix', () => {
      const allowance = getDailyGameAllowance('user-test-1', 'secret_word');
      expect(allowance.maxDailyPlays).toBe(3);
      expect(allowance.remainingPlays).toBe(3);
      expect(allowance.canPlay).toBe(true);
    });

    it('records gameplay and decrements remaining plays', () => {
      const userId = 'user-record-test';
      const session = recordGamePlay(userId, 'secret_word', 100);

      expect(session.id).toBeDefined();
      expect(session.gameId).toBe('secret_word');
      expect(session.score).toBe(100);
      expect(session.completed).toBe(true);
      expect(session.rewardCoins).toBeGreaterThan(0);
      expect(session.rewardXp).toBeGreaterThan(0);

      const updatedAllowance = getDailyGameAllowance(userId, 'secret_word');
      expect(updatedAllowance.remainingPlays).toBe(2);
      expect(updatedAllowance.canPlay).toBe(true);
    });

    it('prevents playing when daily allowance is exhausted', () => {
      const userId = 'user-exhaust-test';
      recordGamePlay(userId, 'secret_word', 100);
      recordGamePlay(userId, 'secret_word', 80);
      recordGamePlay(userId, 'secret_word', 90);

      const finalAllowance = getDailyGameAllowance(userId, 'secret_word');
      expect(finalAllowance.remainingPlays).toBe(0);
      expect(finalAllowance.canPlay).toBe(false);
    });
  });

  describe('Task 4 Compatibility Mechanics', () => {
    it('generates 12 memory cards with 6 matching pairs', () => {
      const cards = generateMemoryCards();
      expect(cards.length).toBe(12);
      const uniqueIds = new Set(cards.map((c) => c.pairId));
      expect(uniqueIds.size).toBe(6);
    });

    it('determines server-authoritative spin outcome with valid segment angle', () => {
      const outcome = determineSpinOutcome('user-123', '2026-11-20');
      expect(outcome.segmentIndex).toBeGreaterThanOrEqual(0);
      expect(outcome.segmentIndex).toBeLessThan(8);
      expect(outcome.targetAngle).toBeGreaterThan(0);
    });
  });
});
