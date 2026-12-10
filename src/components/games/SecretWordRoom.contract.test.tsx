// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The room as he asked for it: the picture lives inside a frame of its own with
// nothing of it running behind the card, the clock is five minutes, and the riddle
// is the last thing on the card, showing only once every letter is placed.

vi.mock('canvas-confetti', () => ({ default: () => {} }));
vi.mock('gsap', () => {
  // Motion is not what this file measures: every gsap call is a no-op that keeps
  // its chain shape, so the letters land without an animation to wait on.
  const chain: any = new Proxy(() => chain, { get: () => chain });
  return { default: chain, gsap: chain };
});
vi.mock('../../lib/sound', () => ({ playNotificationSound: () => {} }));
vi.mock('../../lib/miniGamesServer', () => ({
  claimGamePlay: async () => ({ status: 'paid', coins: 0, points: 0 }),
  fetchGameAllowance: async () => ({ remainingPlays: 3, maxPlays: 3 }),
  playRefusalNote: () => '',
}));
vi.mock('../../lib/db', () => ({
  awardGameStars: async () => null,
  exchangeStarsForCoins: async () => null,
}));

import { SecretWordGame } from './SecretWordGame';
import { ROUND_SECONDS, buildSecretWordRound, scoreSecretWordRound } from '../../lib/secretWordEngine';

const DATE = '2026-12-11';

/** jsdom has no scrollIntoView; the room calls it, so it needs somewhere to go. */
const scrollIntoView = vi.fn();

describe('the secret word room', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = scrollIntoView;
    scrollIntoView.mockClear();
  });
  afterEach(() => cleanup());

  it('gives the round five minutes', () => {
    expect(ROUND_SECONDS).toBe(300);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    expect(screen.getByTestId('sw-timer').textContent).toContain('05:00');
  });

  it('keeps the picture inside a frame, with no art behind the card', () => {
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    const frame = screen.getByTestId('sw-frame');
    const picture = screen.getByTestId('sw-picture');
    expect(frame.contains(picture)).toBe(true);
    // The frame is a bordered box of its own, not a full-bleed background layer.
    expect(frame.className).toContain('border');
    expect(frame.className).not.toContain('absolute');
    // The art is a portrait illustration: the frame is portrait too, so the whole
    // picture shows instead of a cropped band of it.
    expect(picture.className).toContain('object-cover');
    expect(picture.className).toContain('aspect-[3/4]');
    expect(picture.className).not.toContain('h-full');
  });

  it('shows the riddle only after the last letter is placed', async () => {
    const round = buildSecretWordRound(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);

    expect(screen.queryByTestId('sw-riddle')).toBeNull();

    // The tiles as the box draws them, in order.
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-tile]'));
    const used: number[] = [];
    const pick = (letter: string) => {
      const node = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() === letter);
      if (!node) throw new Error(`no tile left for ${letter}`);
      const index = Number(node.getAttribute('data-tile'));
      used.push(tiles.indexOf(node));
      return index;
    };

    const word = round.word.split('');
    // Every letter but the last: the riddle stays away.
    for (const letter of word.slice(0, -1)) {
      fireEvent.click(screen.getByTestId(`sw-tile-${pick(letter)}`));
    }
    expect(screen.queryByTestId('sw-riddle')).toBeNull();

    // The last letter, a wrong one, so the round is still in play and the riddle shows.
    const wrong = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() !== word[word.length - 1]);
    expect(wrong).toBeTruthy();
    fireEvent.click(screen.getByTestId(`sw-tile-${Number(wrong!.getAttribute('data-tile'))}`));

    await waitFor(() => expect(screen.getByTestId('sw-riddle')).toBeTruthy());
    expect(screen.getByTestId('sw-riddle').textContent).toContain(round.clue);
  });

  it('brings the riddle into view when it appears, and only once', async () => {
    // A phone where the end of the card is below the fold.
    const rect = { top: 1200, bottom: 1253, left: 0, right: 300, width: 300, height: 53, x: 0, y: 1200, toJSON: () => ({}) } as unknown as DOMRect;
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect);
    const scrollSpy = vi.fn();
    const originalScrollTo = window.scrollTo;
    window.scrollTo = scrollSpy as unknown as typeof window.scrollTo;

    const round = buildSecretWordRound(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);

    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-tile]'));
    const used: number[] = [];
    const pick = (letter: string) => {
      const node = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() === letter);
      if (!node) throw new Error(`no tile left for ${letter}`);
      used.push(tiles.indexOf(node));
      return Number(node.getAttribute('data-tile'));
    };

    const word = round.word.split('');
    for (const letter of word.slice(0, -1)) {
      fireEvent.click(screen.getByTestId(`sw-tile-${pick(letter)}`));
    }
    // No riddle yet, so nothing to scroll to.
    expect(scrollSpy).not.toHaveBeenCalled();

    const wrong = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() !== word[word.length - 1]);
    fireEvent.click(screen.getByTestId(`sw-tile-${Number(wrong!.getAttribute('data-tile'))}`));

    await waitFor(() => expect(screen.getByTestId('sw-riddle')).toBeTruthy());
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    const arg = scrollSpy.mock.calls[0][0] as ScrollToOptions;
    expect(arg.behavior).toBe('smooth');
    // The panel comes to rest with air under it: bottom 1253 in a 768 viewport, 24 of air.
    expect(arg.top).toBe(1253 - (768 - 24));

    window.scrollTo = originalScrollTo;
    rectSpy.mockRestore();
  });

  it('leaves the page alone when the riddle already sits in view with air around it', async () => {
    const rect = { top: 100, bottom: 153, left: 0, right: 300, width: 300, height: 53, x: 0, y: 100, toJSON: () => ({}) } as unknown as DOMRect;
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect);
    const scrollSpy = vi.fn();
    const originalScrollTo = window.scrollTo;
    window.scrollTo = scrollSpy as unknown as typeof window.scrollTo;

    const round = buildSecretWordRound(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-tile]'));
    const used: number[] = [];
    const pick = (letter: string) => {
      const node = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() === letter);
      if (!node) throw new Error(`no tile left for ${letter}`);
      used.push(tiles.indexOf(node));
      return Number(node.getAttribute('data-tile'));
    };
    const word = round.word.split('');
    for (const letter of word.slice(0, -1)) {
      fireEvent.click(screen.getByTestId(`sw-tile-${pick(letter)}`));
    }
    // A wrong last letter completes the row without ending the round.
    const wrong = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() !== word[word.length - 1]);
    fireEvent.click(screen.getByTestId(`sw-tile-${Number(wrong!.getAttribute('data-tile'))}`));
    await waitFor(() => expect(screen.getByTestId('sw-riddle')).toBeTruthy());
    expect(scrollSpy).not.toHaveBeenCalled();

    window.scrollTo = originalScrollTo;
    rectSpy.mockRestore();
  });

  it('keeps the riddle up after a wrong row goes back to the box', async () => {
    const round = buildSecretWordRound(DATE, 0);
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-tile]'));
    const used: number[] = [];
    const pick = (letter: string) => {
      const node = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() === letter);
      if (!node) throw new Error(`no tile left for ${letter}`);
      used.push(tiles.indexOf(node));
      return Number(node.getAttribute('data-tile'));
    };
    const word = round.word.split('');
    for (const letter of word.slice(0, -1)) {
      fireEvent.click(screen.getByTestId(`sw-tile-${pick(letter)}`));
    }
    const wrong = tiles.find((tile, i) => !used.includes(i) && (tile.textContent ?? '').trim() !== word[word.length - 1]);
    fireEvent.click(screen.getByTestId(`sw-tile-${Number(wrong!.getAttribute('data-tile'))}`));

    // The wrong row goes back to the box...
    await new Promise((resolve) => setTimeout(resolve, 800));
    // The letters are back in the box, not in the slots.
    expect(screen.getByTestId('sw-slot-0').textContent?.trim()).not.toBe(word[0]);
    // ...and the riddle stays readable until the player starts the next row.
    expect(screen.getByTestId('sw-riddle')).toBeTruthy();

    const first = tiles.find((tile) => !(tile as HTMLElement).hasAttribute('disabled') && (tile.textContent ?? '').trim().length > 0);
    fireEvent.click(screen.getByTestId(`sw-tile-${Number(first!.getAttribute('data-tile'))}`));
    await waitFor(() => expect(screen.queryByTestId('sw-riddle')).toBeNull());
  });

  it('gives the level chip and the topic their own space on the round line', () => {
    render(<SecretWordGame initialDate={DATE} levelIndex={2} userId="player-1" />);
    const chip = screen.getByTestId('sw-level');
    const category = screen.getByTestId('sw-category');
    const line = screen.getByTestId('sw-round-line');

    // Both sit on the round's own line, which wraps instead of squeezing them together.
    expect(line.contains(chip)).toBe(true);
    expect(line.contains(category)).toBe(true);
    expect(line.className).toContain('flex-wrap');
    expect(line.className).toContain('gap-x-2');
    expect(chip.className).toContain('shrink-0');
    expect(chip.className).not.toContain('absolute');
    expect(category.className).not.toContain('absolute');

    // And that line is outside the title block, so nothing shares the title's space.
    const title = screen.getByRole('heading', { name: 'كلمة السر' });
    expect(title.contains(chip)).toBe(false);
    expect(title.parentElement?.contains(chip)).toBe(false);
    // The longest topic the room can produce is still there in full.
    expect(category.textContent?.trim()).toBe('بلدان عربية');
  });

  it('no longer prints the riddle above the slots', () => {
    render(<SecretWordGame initialDate={DATE} levelIndex={0} userId="player-1" />);
    expect(screen.queryByTestId('sw-clue')).toBeNull();
    // The letter count is still up top, so the player knows how long the word is.
    expect(screen.getByTestId('sw-letter-count').textContent).toContain(String(buildSecretWordRound(DATE, 0).word.length));
  });

  it('pays the same points for the same speed on the longer clock', () => {
    const word = 'تمساح';
    // Half the clock gone, on the old 45 second round and on the five minute one.
    const halfOfOld = scoreSecretWordRound({ word, solved: true, secondsLeft: 22.5, hintsUsed: 0, clockSeconds: 45 });
    const halfOfNew = scoreSecretWordRound({ word, solved: true, secondsLeft: ROUND_SECONDS / 2, hintsUsed: 0, clockSeconds: ROUND_SECONDS });
    expect(halfOfNew).toBe(halfOfOld);
    // A full clock pays the old maximum, not five minutes' worth of seconds.
    const fullOld = scoreSecretWordRound({ word, solved: true, secondsLeft: 45, hintsUsed: 0, clockSeconds: 45 });
    const fullNew = scoreSecretWordRound({ word, solved: true, secondsLeft: ROUND_SECONDS, hintsUsed: 0, clockSeconds: ROUND_SECONDS });
    expect(fullNew).toBe(fullOld);
    expect(fullNew).toBe(140);
  });
});
