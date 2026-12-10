// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

// The attempts tile sat on «جارٍ التحقق…» for a whole forty-five second round because a null
// allowance meant both "still reading" and "could not read". A player who never learns how many
// attempts they have left is worse off than one who sees that the number could not be read, so
// the read now carries its own state and gives up on a deadline.

const { fetchGameAllowance } = vi.hoisted(() => ({ fetchGameAllowance: vi.fn() }));

vi.mock('../../lib/miniGamesServer', () => ({
  fetchGameAllowance,
  claimGamePlay: vi.fn(),
  playRefusalNote: () => '',
}));

import { CosmicMatchGame } from './CosmicMatchGame';

afterEach(() => {
  cleanup();
  fetchGameAllowance.mockReset();
  vi.useRealTimers();
});

describe('the attempts tile stops verifying when the read does not answer', () => {
  it('says the attempts could not be read once the deadline passes', async () => {
    vi.useFakeTimers();
    fetchGameAllowance.mockReturnValue(new Promise(() => {}));

    render(<CosmicMatchGame userId="allowance-unread" />);
    expect(screen.getAllByText(/جارٍ التحقق/).length).toBeGreaterThan(0);

    await act(async () => {
      vi.advanceTimersByTime(8000);
    });

    expect(screen.getByTestId('cm-allowance-unread').textContent).toBe('تعذر التحقق');
    expect(screen.queryByText(/جارٍ التحقق/)).toBeNull();
  });

  it('shows the number when the read answers', async () => {
    vi.useFakeTimers();
    fetchGameAllowance.mockResolvedValue({ remainingPlays: 2, maxDailyPlays: 3, canPlay: true });

    render(<CosmicMatchGame userId="allowance-answered" />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByTestId('cm-allowance-unread')).toBeNull();
    expect(screen.getByText('2 / 3')).toBeTruthy();
  });

  it('still shows the number when a slow answer arrives after the deadline', async () => {
    vi.useFakeTimers();
    let resolveRead: (value: { remainingPlays: number; maxDailyPlays: number; canPlay: boolean }) => void = () => {};
    fetchGameAllowance.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    render(<CosmicMatchGame userId="allowance-late" />);
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByTestId('cm-allowance-unread')).toBeTruthy();

    await act(async () => {
      resolveRead({ remainingPlays: 1, maxDailyPlays: 3, canPlay: true });
      await Promise.resolve();
    });

    expect(screen.queryByTestId('cm-allowance-unread')).toBeNull();
    expect(screen.getByText('1 / 3')).toBeTruthy();
  });
});
