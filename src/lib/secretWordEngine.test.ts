import { describe, expect, it } from 'vitest';
import {
  answersFor,
  BOX_SIZE,
  buildSecretWordRound,
  HINT_COST_POINTS,
  MAX_ANSWER_LENGTH,
  MIN_ANSWER_LENGTH,
  ROUND_SECONDS,
  scrambleTiles,
  scoreSecretWordRound,
  SECRET_WORD_CATEGORIES,
  TIME_BONUS_MAX,
  wordPoints,
} from './secretWordEngine';
import { SECRET_WORD_THEMES } from '../data/gameLevels';

const days = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];

describe('secretWordEngine', () => {
  it('gives every topic words the box can hold', () => {
    expect(SECRET_WORD_CATEGORIES.length).toBeGreaterThanOrEqual(5);
    SECRET_WORD_CATEGORIES.forEach((category) => {
      expect(category.answers.length).toBeGreaterThanOrEqual(10);
      category.answers.forEach(({ word, clue }) => {
        expect(word.length).toBeGreaterThanOrEqual(MIN_ANSWER_LENGTH);
        expect(word.length).toBeLessThanOrEqual(MAX_ANSWER_LENGTH);
        expect(clue.trim().length).toBeGreaterThan(3);
        expect(clue).not.toContain(word);
      });
    });
  });

  it('asks for a word from the topic the level runs on', () => {
    days.forEach((day) => {
      for (let level = 0; level < 8; level++) {
        const round = buildSecretWordRound(day, level);
        const theme = SECRET_WORD_THEMES.find((row) => row.id === round.categoryId);
        expect(theme).toBeTruthy();
        expect(answersFor(theme!).map((answer) => answer.word)).toContain(round.word);
        expect(round.clue).toBe(theme!.clues?.[round.word]);
        expect(round.level).toBe(level + 1);
        expect(round.seconds).toBe(ROUND_SECONDS);
      }
    });
  });

  it('fills a square box with the word plus decoys, and never hands over the answer', () => {
    days.forEach((day) => {
      for (let level = 0; level < 6; level++) {
        const round = buildSecretWordRound(day, level);
        expect(round.size).toBe(BOX_SIZE);
        expect(round.tiles).toHaveLength(BOX_SIZE * BOX_SIZE);

        // Every letter of the answer is in the box, exactly as often as it appears.
        const pool = [...round.tiles];
        round.word.split('').forEach((letter) => {
          const at = pool.indexOf(letter);
          expect(at).toBeGreaterThanOrEqual(0);
          pool.splice(at, 1);
        });

        // The answer does not read off the box, whole or along the first row.
        expect(round.tiles.join('')).not.toBe(round.word);
        expect(round.tiles.slice(0, round.word.length).join('')).not.toBe(round.word);
        // The leftovers are not letters the answer already has.
        pool.forEach((letter) => expect(round.word).not.toContain(letter));
      }
    });
  });

  it('is the same round on every device and a different one per level', () => {
    const once = buildSecretWordRound('2026-12-09', 3);
    const again = buildSecretWordRound('2026-12-09', 3);
    expect(again).toEqual(once);

    const words = [0, 1, 2, 3, 4, 5].map((level) => buildSecretWordRound('2026-12-09', level).word);
    expect(new Set(words).size).toBe(words.length);

    // Another day deals the topic deck again: a different word is possible, but
    // the round is always a valid one from the same topic.
    const otherDay = buildSecretWordRound('2026-12-10', 3);
    expect(otherDay.categoryId).toBe(once.categoryId);
    expect(otherDay.tiles).toHaveLength(BOX_SIZE * BOX_SIZE);
    expect(otherDay.level).toBe(once.level);
  });

  it('walks a topic deck instead of repeating a word', () => {
    const words = Array.from({ length: 10 }, (_, level) => buildSecretWordRound('2026-12-09', level, 'fruits').word);
    expect(new Set(words).size).toBe(words.length);
  });

  it('moves the topic on every level', () => {
    const topics = [0, 1, 2, 3, 4].map((level) => buildSecretWordRound('2026-12-09', level).categoryId);
    expect(new Set(topics).size).toBe(topics.length);
  });

  it('scrambles the same word the same way for the same seed', () => {
    const first = scrambleTiles('تمساح', 1);
    const again = scrambleTiles('تمساح', 1);
    expect(again).toEqual(first);
    expect(first).toHaveLength(BOX_SIZE * BOX_SIZE);
    ['ت', 'م', 'س', 'ا', 'ح'].forEach((letter) => expect(first).toContain(letter));
  });

  it('scores the word, the clock left and the hints', () => {
    expect(wordPoints('تمساح')).toBe(50);
    const clean = scoreSecretWordRound({ word: 'تمساح', solved: true, secondsLeft: 30, hintsUsed: 0, clockSeconds: 45 });
    const hinted = scoreSecretWordRound({ word: 'تمساح', solved: true, secondsLeft: 30, hintsUsed: 2, clockSeconds: 45 });
    expect(clean - hinted).toBe(2 * HINT_COST_POINTS);
    expect(clean).toBe(110);
    expect(scoreSecretWordRound({ word: 'تمساح', solved: false, secondsLeft: 0, hintsUsed: 0, clockSeconds: 45 })).toBe(0);
    // A hint can eat the whole round but never pays negative points.
    expect(scoreSecretWordRound({ word: 'بطة', solved: true, secondsLeft: 0, hintsUsed: 9, clockSeconds: 45 })).toBe(0);
  });

  it('runs five minutes and pays the clock as a share of it', () => {
    expect(ROUND_SECONDS).toBe(300);
    expect(TIME_BONUS_MAX).toBe(90);
    // Ten seconds left is ten seconds left: worth 20 points on the old clock, and
    // a tenth of the bonus on the new one, so the economy is untouched.
    expect(scoreSecretWordRound({ word: 'تمساح', solved: true, secondsLeft: 10, hintsUsed: 0, clockSeconds: 45 })).toBe(70);
    expect(scoreSecretWordRound({ word: 'تمساح', solved: true, secondsLeft: 10, hintsUsed: 0, clockSeconds: 300 })).toBe(53);
    // Never more than the old maximum, whatever the clock.
    expect(scoreSecretWordRound({ word: 'تمساح', solved: true, secondsLeft: 9999, hintsUsed: 0, clockSeconds: 300 })).toBe(140);
  });

});
