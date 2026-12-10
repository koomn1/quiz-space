// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The box floats over the app now. What has to hold: it is one small button, it says
// whether the box can be opened without any text when it can, it carries the countdown
// when it cannot, and tapping it opens the box experience in a panel that closes.

const getDailyRewardBoxStatus = vi.fn();

vi.mock('../../lib/db', () => ({
  getDailyRewardBoxStatus: (...args: unknown[]) => getDailyRewardBoxStatus(...args),
}));

vi.mock('./DailyRewardBoxCard', () => ({
  DailyRewardBoxCard: () => <div data-testid="daily-reward-box-stub">box</div>,
}));

import { DailyBoxWidget, compactCountdown } from './DailyBoxWidget';

const ready = { claimedToday: false, nextAvailableAt: null };
const locked = { claimedToday: true, nextAvailableAt: new Date(Date.now() + 3 * 3_600_000 + 25 * 60_000).toISOString() };

describe('the daily box widget', () => {
  beforeEach(() => {
    getDailyRewardBoxStatus.mockReset();
  });
  afterEach(() => cleanup());

  it('renders nothing without a member, so the auth screens never show it', () => {
    getDailyRewardBoxStatus.mockResolvedValue(ready);
    const { container } = render(<DailyBoxWidget userId={null} />);
    expect(container.querySelector('[data-testid="daily-box-widget"]')).toBeNull();
  });

  it('is one small fixed button in the corner, ready and wordless when the box is open', async () => {
    getDailyRewardBoxStatus.mockResolvedValue(ready);
    render(<DailyBoxWidget userId="user-1" />);

    const button = await screen.findByTestId('daily-box-widget');
    expect(button.getAttribute('data-state')).toBe('ready');
    expect(button.className).toContain('fixed');
    expect(button.className).toContain('right-4');
    expect(button.className).toMatch(/h-1[45]\b/);
    expect(button.textContent).toBe('');
    expect(button.getAttribute('aria-label')).toContain('صندوق الجوائز اليومي');
  });

  it('dims and shows the countdown in its smallest readable form when the box is spent', async () => {
    getDailyRewardBoxStatus.mockResolvedValue(locked);
    render(<DailyBoxWidget userId="user-1" />);

    const button = await screen.findByTestId('daily-box-widget');
    await waitFor(() => expect(button.getAttribute('data-state')).toBe('locked'));
    expect(button.className).toContain('text-slate-400');
    const countdown = screen.getByTestId('daily-box-widget-countdown');
    expect(countdown.textContent).toMatch(/^\d+:\d{2}$/);
    expect(button.getAttribute('aria-label')).toContain(countdown.textContent!);
  });

  it('opens the box experience in a panel that closes, so it is never a dead end', async () => {
    getDailyRewardBoxStatus.mockResolvedValue(ready);
    render(<DailyBoxWidget userId="user-1" />);

    fireEvent.click(await screen.findByTestId('daily-box-widget'));
    expect(screen.getByTestId('daily-box-panel')).toBeTruthy();
    expect(screen.getByTestId('daily-reward-box-stub')).toBeTruthy();

    fireEvent.click(screen.getByTestId('daily-box-panel-close'));
    expect(screen.queryByTestId('daily-box-panel')).toBeNull();
  });

  it('closes on Escape as well as the close control', async () => {
    getDailyRewardBoxStatus.mockResolvedValue(ready);
    render(<DailyBoxWidget userId="user-1" />);

    fireEvent.click(await screen.findByTestId('daily-box-widget'));
    expect(screen.getByTestId('daily-box-panel')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('daily-box-panel')).toBeNull());
  });
});

describe('the compact countdown', () => {
  it('drops the seconds once there are hours left', () => {
    expect(compactCountdown(3 * 3_600_000 + 25 * 60_000, 0)).toBe('3:25');
  });

  it('keeps minutes and seconds under the last hour', () => {
    expect(compactCountdown(9 * 60_000 + 5_000, 0)).toBe('9:05');
  });

  it('never goes negative', () => {
    expect(compactCountdown(0, 60_000)).toBe('0:00');
  });
});
