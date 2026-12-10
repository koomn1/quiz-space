import { describe, expect, it } from 'vitest';
import SecretWordGameDefault, { SecretWordGame } from './SecretWordGame';
import { buildSecretWordRound } from '../../lib/secretWordEngine';

describe('SecretWordGame component', () => {
  it('exports SecretWordGame as a valid React component function', () => {
    expect(typeof SecretWordGame).toBe('function');
    expect(typeof SecretWordGameDefault).toBe('function');
  });

  it('plays a round the engine can actually build', () => {
    const round = buildSecretWordRound('2026-12-09', 0);
    expect(round.word.length).toBeGreaterThanOrEqual(3);
    expect(round.tiles).toHaveLength(round.size * round.size);
    // The clue is the only thing telling the player what to build.
    expect(round.clue.trim().length).toBeGreaterThan(0);
    // Every letter of the answer is in the box for the player to tap.
    round.word.split('').forEach((letter) => expect(round.tiles).toContain(letter));
  });
});
