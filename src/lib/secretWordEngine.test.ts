import { describe, expect, it } from 'vitest';
import {
  buildSecretWordLevel,
  categoryForLevel,
  GRID_SIZE,
  planForLevel,
  HINT_COST_POINTS,
  packLevel,
  scoreSecretWordLevel,
  SECRET_WORD_CATEGORIES,
  summarizeSecretWordRun,
  wordBetween,
  wordPoints,
} from './secretWordEngine';

describe('secretWordEngine', () => {
  const days = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
  const levels = days.map((day) => buildSecretWordLevel(day, 0));

  it('builds a full grid for every day', () => {
    levels.forEach((level) => {
      expect(level.grid).toHaveLength(level.size);
      level.grid.forEach((row) => {
        expect(row).toHaveLength(level.size);
        row.forEach((cell) => expect(cell).toHaveLength(1));
      });
    });
  });

  it('leaves exactly the secret word on the board', () => {
    levels.forEach((level) => {
      const leftovers = level.leftover.map(([r, c]) => level.grid[r][c]).join('');
      expect(leftovers).toBe(level.secret);
      expect(level.leftover).toHaveLength(level.secret.length);
    });
  });

  it('spells every listed word along its placement', () => {
    levels.forEach((level) => {
      expect(level.words.length).toBeGreaterThanOrEqual(7);
      level.placements.forEach((placement) => {
        const spelled = placement.cells.map(([r, c]) => level.grid[r][c]).join('');
        expect(spelled).toBe(placement.word);
      });
    });
  });

  it('selects a word from its two ends, in either order', () => {
    const level = levels[0];
    const placement = level.placements[0];
    const first = placement.cells[0];
    const last = placement.cells[placement.cells.length - 1];
    expect(wordBetween(level, first, last)).toBe(placement.word);
    expect(wordBetween(level, last, first)).toBe(placement.word);
    expect(wordBetween(level, [0, 0], [GRID_SIZE - 1, GRID_SIZE - 1])).not.toBe(placement.word);
  });

  it('is deterministic per day and different across days', () => {
    const again = buildSecretWordLevel('2026-12-09', 0);
    expect(again.grid).toEqual(levels[0].grid);
    const shapes = levels.map((l) => l.grid.map((r) => r.join('')).join('|'));
    expect(new Set(shapes).size).toBeGreaterThan(1);
  });

  it('fills the board completely', () => {
    levels.forEach((level) => {
      level.grid.forEach((row) => row.forEach((cell) => expect(cell).toBeTruthy()));
    });
  });

  it('keeps the category word pools usable', () => {
    SECRET_WORD_CATEGORIES.forEach((category) => {
      expect(category.words.length).toBeGreaterThanOrEqual(12);
      expect(category.secrets.length).toBeGreaterThanOrEqual(2);
      category.words.forEach((word) => expect(word.length).toBeLessThanOrEqual(GRID_SIZE));
    });
  });

  it('scores words, time, hints and the secret', () => {
    expect(wordPoints('موز')).toBe(30);
    const clean = scoreSecretWordLevel({ wordsFound: 10, secondsLeft: 40, hintsUsed: 0, solvedSecret: true });
    const hinted = scoreSecretWordLevel({ wordsFound: 10, secondsLeft: 40, hintsUsed: 2, solvedSecret: true });
    expect(clean - hinted).toBe(2 * HINT_COST_POINTS);
    expect(clean).toBeGreaterThan(150);
  });

  it('turns a run into coins and XP inside the arcade range', () => {
    const summary = summarizeSecretWordRun(1200, 1);
    expect(summary.coins).toBe(90);
    expect(summary.xp).toBe(180);
    expect(summarizeSecretWordRun(0, 0).coins).toBe(10);
  });

  it('packLevel refuses a board that cannot hold the secret', () => {
    expect(packLevel(['موز', 'عنب'], 4, 2, 1)).toBeNull();
  });

  it('grows the board once, then one more word per level up to twelve', () => {
    const ladder = [0, 1, 2, 3, 4, 5].map((index) => buildSecretWordLevel('2026-12-09', index));
    expect(ladder.map((level) => level.words.length)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(ladder.map((level) => level.size)).toEqual([6, 6, 7, 7, 7, 7]);
    expect(ladder.map((level) => level.level)).toEqual([1, 2, 3, 4, 5, 6]);
    ladder.forEach((level) => {
      const leftovers = level.leftover.map(([r, c]) => level.grid[r][c]).join('');
      expect(leftovers).toBe(level.secret);
      level.placements.forEach((placement) => {
        expect(placement.cells.map(([r, c]) => level.grid[r][c]).join('')).toBe(placement.word);
      });
    });
  });

  it('changes the topic every level and keeps the word count at twelve after the ladder', () => {
    const topics = [0, 1, 2, 3, 4].map((index) => buildSecretWordLevel('2026-12-09', index).category);
    expect(new Set(topics).size).toBe(5);
    const late = [5, 6, 7].map((index) => buildSecretWordLevel('2026-12-09', index));
    late.forEach((level) => expect(level.words.length).toBe(12));
    expect(late[1].category).not.toBe(late[0].category);
    expect(planForLevel(9)).toEqual({ size: 7, words: 12 });
    expect(categoryForLevel(6).id).toBe(categoryForLevel(1).id);
  });
});
