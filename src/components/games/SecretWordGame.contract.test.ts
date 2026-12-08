import { describe, expect, it } from 'vitest';
import SecretWordGameDefault, { SecretWordGame } from './SecretWordGame';
import { buildSecretWordLevel } from '../../lib/secretWordEngine';

describe('SecretWordGame component', () => {
  it('exports SecretWordGame as a valid React component function', () => {
    expect(typeof SecretWordGame).toBe('function');
    expect(typeof SecretWordGameDefault).toBe('function');
  });

  it('plays a level the engine can actually build', () => {
    const level = buildSecretWordLevel('2026-12-09', 0);
    expect(level.words.length).toBeGreaterThanOrEqual(7);
    // Every listed word must be readable straight off the board.
    level.placements.forEach((placement) => {
      expect(placement.cells.map(([r, c]) => level.grid[r][c]).join('')).toBe(placement.word);
    });
    // The cells no word uses must spell the secret.
    expect(level.leftover.map(([r, c]) => level.grid[r][c]).join('')).toBe(level.secret);
  });
});
