import { describe, expect, it } from 'vitest';
import {
  GRID_SIZE,
  WORDS_PER_LEVEL,
  buildSecretWordLevel,
  canSpell,
  cellsText,
  lineCells,
  matchSelection,
  scoreSecretWordLevel,
  starsForLevel,
} from './secretWordGrid';

const DATES = ['2026-12-11', '2026-12-12', '2026-12-13'];

describe('the secret word grid', () => {
  it('lays every word it asks for, with no cell shared between two words', () => {
    for (const date of DATES) {
      for (let level = 0; level < 12; level += 1) {
        const board = buildSecretWordLevel(date, level);
        expect(board.words.length).toBeGreaterThanOrEqual(3);
        expect(board.words.length).toBeLessThanOrEqual(WORDS_PER_LEVEL);

        const seen = new Set<string>();
        for (const placed of board.words) {
          // The grid reads back the word it was placed as.
          expect(cellsText(placed.cells, board.grid)).toBe(placed.word);
          for (const cell of placed.cells) {
            const key = `${cell.row}-${cell.col}`;
            // Each letter belongs to one word only.
            expect(seen.has(key)).toBe(false);
            seen.add(key);
          }
        }
      }
    }
  });

  it('asks for a word only once and never asks for the secret as one of the words', () => {
    for (const date of DATES) {
      for (let level = 0; level < 12; level += 1) {
        const board = buildSecretWordLevel(date, level);
        const words = board.words.map((placed) => placed.word);
        expect(new Set(words).size).toBe(words.length);
        expect(words).not.toContain(board.secret);
      }
    }
  });

  it('leaves the secret spellable from the letters the words are made of', () => {
    for (const date of DATES) {
      for (let level = 0; level < 12; level += 1) {
        const board = buildSecretWordLevel(date, level);
        expect(canSpell(board.pool, board.secret)).toBe(true);
        expect(board.clue.length).toBeGreaterThan(0);
      }
    }
  });

  it('fills every cell, so a hole never gives a word away', () => {
    const board = buildSecretWordLevel(DATES[0], 0);
    expect(board.grid.length).toBe(GRID_SIZE);
    for (const row of board.grid) {
      expect(row.length).toBe(GRID_SIZE);
      for (const letter of row) expect(letter.length).toBe(1);
    }
  });

  it('builds the same board on every device', () => {
    const first = buildSecretWordLevel(DATES[0], 2);
    const second = buildSecretWordLevel(DATES[0], 2);
    expect(second.grid).toEqual(first.grid);
    expect(second.secret).toBe(first.secret);
    expect(second.words.map((w) => w.word)).toEqual(first.words.map((w) => w.word));
  });

  it('reads a drag as a straight line in any of the eight directions', () => {
    expect(lineCells({ row: 1, col: 1 }, { row: 1, col: 3 })).toHaveLength(3);
    expect(lineCells({ row: 1, col: 3 }, { row: 3, col: 1 })).toHaveLength(3);
    expect(lineCells({ row: 0, col: 0 }, { row: 0, col: 0 })).toHaveLength(1);
    // A bend is not a word.
    expect(lineCells({ row: 0, col: 0 }, { row: 2, col: 1 })).toBeNull();
  });

  it('takes a word the player drags in either reading direction', () => {
    const board = buildSecretWordLevel(DATES[0], 0);
    const placed = board.words[0];
    const forward = matchSelection(placed.cells, board.grid, board.words, []);
    expect(forward?.word).toBe(placed.word);
    const backward = matchSelection([...placed.cells].reverse(), board.grid, board.words, []);
    expect(backward?.word).toBe(placed.word);
    // A word already found is not counted twice.
    expect(matchSelection(placed.cells, board.grid, board.words, [placed.word])).toBeNull();
  });

  it('pays for the words and the secret, and takes the hints off', () => {
    expect(scoreSecretWordLevel({ wordsFound: 6, secretSolved: true, hintsUsed: 0 })).toBe(6 * 25 + 150);
    expect(scoreSecretWordLevel({ wordsFound: 6, secretSolved: true, hintsUsed: 2 })).toBe(6 * 25 + 150 - 40);
    expect(scoreSecretWordLevel({ wordsFound: 4, secretSolved: false, hintsUsed: 0 })).toBe(100);
  });

  it('gives three stars clean, two with one hint, one with more', () => {
    expect(starsForLevel({ secretSolved: true, hintsUsed: 0 })).toBe(3);
    expect(starsForLevel({ secretSolved: true, hintsUsed: 1 })).toBe(2);
    expect(starsForLevel({ secretSolved: true, hintsUsed: 3 })).toBe(1);
    expect(starsForLevel({ secretSolved: false, hintsUsed: 0 })).toBe(0);
  });
});
