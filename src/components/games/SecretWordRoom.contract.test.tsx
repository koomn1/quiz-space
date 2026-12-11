// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('canvas-confetti', () => ({ default: () => {} }));
vi.mock('gsap', () => {
  const chain: any = new Proxy(() => chain, { get: () => chain });
  return { default: { timeline: () => chain }, gsap: chain };
});
vi.mock('../../lib/sound', () => ({ playNotificationSound: () => {} }));

const server = vi.hoisted(() => ({
  fetchSecretWordProgress: vi.fn(),
  clearSecretWordStage: vi.fn(),
  acknowledgeSecretWordAd: vi.fn(),
}));

vi.mock('../../lib/secretWordProgress', () => server);
vi.mock('../../lib/ads/rewardedAd', () => ({
  resolveAdProvider: () => ({ id: 'stub', isConfigured: () => false, showRewardedAd: async () => 'no_provider' }),
  showStageBreakAd: async () => 'no_provider',
}));

import { SecretWordGame } from './SecretWordGame';
import { buildStageBoard } from '../../lib/secretWordStageEngine';
import { stageById } from '../../lib/secretWordStages';
import type { GridCell } from '../../lib/secretWordGrid';

/** jsdom has no hit testing, so a point maps to the cell with its coordinates. */
function stubHitTesting() {
  (document as unknown as { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint = (
    x: number,
    y: number,
  ) => document.querySelector(`[data-cell="${y}-${x}"]`);
}

function drag(from: GridCell, to: GridCell) {
  const grid = screen.getByTestId('sw-grid');
  fireEvent.pointerDown(grid, { clientX: from.col, clientY: from.row, pointerId: 1 });
  fireEvent.pointerMove(grid, { clientX: to.col, clientY: to.row, pointerId: 1 });
  fireEvent.pointerUp(grid, { clientX: to.col, clientY: to.row, pointerId: 1 });
}

const PROGRESS = {
  cleared: [
    { stage: 1, stars: 3, clearedAt: null },
    { stage: 2, stars: 2, clearedAt: null },
  ],
  highestCleared: 2,
  nextStage: 3,
  stagesSinceAd: 2,
  totalStars: 5,
};

describe('the secret word room', () => {
  beforeEach(() => {
    stubHitTesting();
    server.fetchSecretWordProgress.mockReset().mockResolvedValue(PROGRESS);
    server.clearSecretWordStage.mockReset().mockResolvedValue({
      ok: true,
      reason: null,
      stage: 3,
      alreadyCleared: false,
      coinsAwarded: 62,
      xpAwarded: 99,
      starsAwarded: 3,
      progress: { ...PROGRESS, cleared: [...PROGRESS.cleared, { stage: 3, stars: 3, clearedAt: null }], highestCleared: 3, nextStage: 4, stagesSinceAd: 3 },
    });
    server.acknowledgeSecretWordAd.mockReset().mockResolvedValue(null);
  });
  afterEach(() => cleanup());

  it('opens where the member left off', async () => {
    render(<SecretWordGame userId="player-1" />);
    await waitFor(() => expect(screen.getByTestId('secret-word-game').dataset.stage).toBe('3'));
  });

  it('keeps the next stage locked until the one before it is cleared', async () => {
    render(<SecretWordGame userId="player-1" />);
    await waitFor(() => expect(screen.getByTestId('secret-word-game').dataset.stage).toBe('3'));

    fireEvent.click(screen.getByTestId('sw-stages'));
    expect(screen.getByTestId('sw-stage-3').dataset.locked).toBe('false');
    expect(screen.getByTestId('sw-stage-4').dataset.locked).toBe('true');

    fireEvent.click(screen.getByTestId('sw-stage-4'));
    // The board does not move to a locked stage.
    expect(screen.getByTestId('secret-word-game').dataset.stage).toBe('3');
    expect(screen.getByTestId('sw-stage-3').dataset.cleared).toBe('false');
  });

  it('keeps the riddle and the password slots shut until every word is found', async () => {
    const stage = stageById(1)!;
    const board = buildStageBoard(stage);
    render(<SecretWordGame userId="player-1" levelIndex={0} />);

    expect(screen.getByTestId('sw-riddle').textContent).not.toContain(stage.clue);

    board.words.forEach((placed, index) => {
      drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
      expect(screen.getByTestId(`sw-word-${index}`).dataset.found).toBe('true');
      if (index < board.words.length - 1) {
        expect(screen.getByTestId('sw-riddle').textContent).not.toContain(stage.clue);
        expect(screen.queryByTestId('sw-pool')).toBeNull();
      }
    });

    await waitFor(() => expect(screen.getByTestId('sw-riddle').textContent).toContain(stage.clue), { timeout: 3000 });
    expect(screen.getByTestId('sw-pool')).toBeTruthy();
    expect(screen.getByTestId('sw-slots').children).toHaveLength(stage.password.length);
  });

  it('spells the password from the letters the board left and clears the stage once', async () => {
    const stage = stageById(1)!;
    const board = buildStageBoard(stage);
    render(<SecretWordGame userId="player-1" levelIndex={0} />);

    for (const placed of board.words) drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    await waitFor(() => expect(screen.getByTestId('sw-pool')).toBeTruthy(), { timeout: 3000 });

    const used: number[] = [];
    for (const letter of stage.password) {
      const index = board.pool.findIndex((value, i) => value === letter && !used.includes(i));
      expect(index).toBeGreaterThanOrEqual(0);
      used.push(index);
      fireEvent.click(screen.getByTestId(`sw-pool-${index}`));
    }

    await waitFor(() => expect(screen.getByTestId('sw-done')).toBeTruthy());
    expect(screen.getByTestId('sw-answer').textContent).toBe(stage.password);
    expect(server.clearSecretWordStage).toHaveBeenCalledTimes(1);
    expect(server.clearSecretWordStage.mock.calls[0][0]).toBe(1);
    // Three stars for a clean run.
    expect(screen.getByTestId('sw-stars').querySelectorAll('svg')).toHaveLength(3);
    // No ad provider is configured, so no ad overlay ever appeared.
    expect(screen.queryByTestId('sw-ad')).toBeNull();
  });

  it('never loses the stage over a wrong password, and costs nothing', async () => {
    const stage = stageById(1)!;
    const board = buildStageBoard(stage);
    render(<SecretWordGame userId="player-1" levelIndex={0} />);

    for (const placed of board.words) drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    await waitFor(() => expect(screen.getByTestId('sw-pool')).toBeTruthy(), { timeout: 3000 });

    // Spell it with the first two letters swapped: a real try, in the wrong order.
    const order: number[] = [];
    const used: number[] = [];
    for (const letter of stage.password) {
      const index = board.pool.findIndex((value, i) => value === letter && !used.includes(i));
      used.push(index);
      order.push(index);
    }
    [order[0], order[1]] = [order[1], order[0]];
    for (const index of order) fireEvent.click(screen.getByTestId(`sw-pool-${index}`));

    // The answer is not sent, the stage is not finished, and the letters stay put.
    expect(server.clearSecretWordStage).not.toHaveBeenCalled();
    expect(screen.queryByTestId('sw-done')).toBeNull();
    expect(screen.getByTestId('sw-wrong')).toBeTruthy();
    expect(screen.getByTestId('sw-slot-0').dataset.wrong).toBe('true');
    expect(screen.getByTestId('sw-slot-2').dataset.wrong).toBeUndefined();

    // Take the letters back and spell it in the right order: it clears, once.
    fireEvent.click(screen.getByTestId('sw-slot-0'));
    const corrected: number[] = [];
    const spent: number[] = [];
    for (const letter of stage.password) {
      const index = board.pool.findIndex((value, i) => value === letter && !spent.includes(i));
      spent.push(index);
      corrected.push(index);
    }
    for (const index of corrected) fireEvent.click(screen.getByTestId(`sw-pool-${index}`));

    await waitFor(() => expect(screen.getByTestId('sw-done')).toBeTruthy());
    expect(server.clearSecretWordStage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('sw-answer').textContent).toBe(stage.password);
  });

  it('counts a word once, however many times it is dragged', () => {
    const board = buildStageBoard(stageById(1)!);
    render(<SecretWordGame userId="player-1" levelIndex={0} />);
    const placed = board.words[0];
    drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    drag(placed.cells[0], placed.cells[placed.cells.length - 1]);
    expect(screen.getByTestId('sw-word-0').dataset.found).toBe('true');
    expect(screen.getByTestId('sw-word-1').dataset.found).toBe('false');
  });
});
