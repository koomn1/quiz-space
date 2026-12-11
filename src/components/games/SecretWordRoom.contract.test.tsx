// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The room as he asked for it: no clock on the board, no guessing. The player
// drags across the grid to find every word the level asks for, and only when the
// last one is found does the riddle appear and the secret get spelled out of the
// letters those words are made of.

vi.mock('canvas-confetti', () => ({ default: () => {} }));
vi.mock('gsap', () => {
  const chain: any = new Proxy(() => chain, { get: () => chain });
  return { default: chain, gsap: chain };
});
vi.mock('../../lib/sound', () => ({ playNotificationSound: () => {} }));
vi.mock('../../lib/miniGamesServer', () => ({
  claimGamePlay: async () => ({ status: 'paid', coins: 10, points: 40, coinsAwarded: 10, xpAwarded: 16, ok: true, reason: null, allowance: null }),
  fetchGameAllowance: async () => ({ remainingPlays: 3, maxDailyPlays: 3, canPlay: true }),
  playRefusalNote: () => '',
}));
vi.mock('../../lib/db', () => ({
  awardGameStars: async () => null,
  exchangeStarsForCoins: async () => null,
  getGameProgress: async () => null,
}));

import { SecretWordGame } from './SecretWordGame';
import { buildSecretWordLevel, DECOY_COUNT, type GridCell } from '../../lib/secretWordGrid';

const DATE = '2026-12-11';

/** jsdom has no hit testing, so a point maps to the cell with its coordinates. */
function stubHitTesting() {
  (document as unknown as { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint = (
    x: number,
    y: number,
  ) => document.querySelector(`[data-cell="${y}-${x}"]`);
}

/** Drags across a line of cells the way a finger would. */
function drag(from: GridCell, to: GridCell) {
  const grid = screen.getByTestId('sw-grid');
  fireEvent.pointerDown(grid, { clientX: from.col, clientY: from.row, pointerId: 1 });
  fireEvent.pointerMove(grid, { clientX: to.col, clientY: to.row, pointerId: 1 });
  fireEvent.pointerUp(grid, { clientX: to.col, clientY: to.row, pointerId: 1 });
}

describe('the secret word room', () => {
  beforeEach(() => {
    stubHitTesting();
  });
  afterEach(() => cleanup());

  it('puts no clock on the board', () => {
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    expect(screen.queryByTestId('sw-timer')).toBeNull();
    // The level is a board and the words it asks for, and nothing counts down.
    expect(screen.getByTestId('sw-grid')).toBeTruthy();
    expect(screen.getByTestId('sw-progress').textContent).toContain('0');
  });

  it('keeps the riddle away until every word is found', async () => {
    const level = buildSecretWordLevel(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);

    expect(screen.queryByTestId('sw-riddle')).toBeNull();

    level.words.forEach((placed, index) => {
      drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
      expect(screen.getByTestId(`sw-word-${index}`).dataset.found).toBe('true');
      if (index < level.words.length - 1) {
        // Still words to find, so still no riddle.
        expect(screen.queryByTestId('sw-riddle')).toBeNull();
      }
    });

    await waitFor(() => expect(screen.getByTestId('sw-riddle')).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByTestId('sw-riddle').textContent).toContain(level.clue);
  });

  it('offers the answer letters and a few decoys from the words he found, not the whole board', async () => {
    const level = buildSecretWordLevel(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);

    for (const placed of level.words) drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    await waitFor(() => expect(screen.getByTestId('sw-secret')).toBeTruthy(), { timeout: 3000 });

    // The pool is what the board left over: the answer's letters and the decoys,
    // and it is the same letters the cells left unfound are carrying.
    const tiles = level.pool.length;
    expect(tiles).toBe(level.secret.length + DECOY_COUNT);
    for (let index = 0; index < tiles; index += 1) {
      const cell = level.leftovers[index];
      expect(screen.getByTestId(`sw-cell-${cell.row}-${cell.col}`).textContent).toBe(level.pool[index]);
    }
    expect(screen.getByTestId(`sw-pool-${tiles - 1}`)).toBeTruthy();
    expect(screen.queryByTestId(`sw-pool-${tiles}`)).toBeNull();
    expect(screen.getAllByTestId('sw-slots')[0].children).toHaveLength(level.secret.length);
  });

  it('finishes the level when the secret is spelled from those letters', async () => {
    const level = buildSecretWordLevel(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);

    for (const placed of level.words) drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    await waitFor(() => expect(screen.getByTestId('sw-secret')).toBeTruthy(), { timeout: 3000 });

    // Pick the secret's letters out of the pool, in order.
    const used: number[] = [];
    for (const letter of level.secret) {
      const index = level.pool.findIndex((value, i) => value === letter && !used.includes(i));
      expect(index).toBeGreaterThanOrEqual(0);
      used.push(index);
      fireEvent.click(screen.getByTestId(`sw-pool-${index}`));
    }

    await waitFor(() => expect(screen.getByTestId('sw-done')).toBeTruthy());
    expect(screen.getByTestId('sw-answer').textContent).toBe(level.secret);
    // Every word found, clean: the level pays three stars.
    expect(screen.getByTestId('sw-stars').querySelectorAll('svg')).toHaveLength(3);
  });

  it('counts a word once, however many times it is dragged', () => {
    const level = buildSecretWordLevel(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    const placed = level.words[0];
    drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    expect(screen.getByTestId('sw-progress').textContent).toContain('1');
  });

  it('leaves the board alone when the drag is not a word', () => {
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    // A diagonal run of four cells that no word was laid on.
    drag({ row: 6, col: 0 }, { row: 3, col: 3 });
    expect(screen.getByTestId('sw-progress').textContent).toContain('0');
  });
});
