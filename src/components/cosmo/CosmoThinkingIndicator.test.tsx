// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ThinkingRow } from './CosmoThinkingIndicator';
import type { CosmoPalette } from './CosmoPalette';

beforeAll(() => {
  // jsdom has neither, and the React Bits thought line measures itself with the first and
  // asks for reduced motion with the second.
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

afterEach(cleanup);

const THEME = {
  FG: '#0f172a',
  SUBTLE_TEXT: '#64748b',
  BORDER: '#2AC3BB40',
  CARD: '#ffffff',
  SURFACE: '#ffffff',
  IS_DARK: false,
} as unknown as CosmoPalette;

describe('Cosmo waiting state', () => {
  it('waits as one thought line in Cosmo voice, with no orb card under it', () => {
    const { container } = render(<ThinkingRow isAr theme={THEME} />);
    expect(screen.getAllByText('كوزمو بيفكر…').length).toBeGreaterThan(0);
    // The orb and the second, explanatory line are what the thought line replaced.
    expect(container.querySelector('[aria-label="Cosmo thinking"]')).toBeNull();
    expect(screen.queryByText(/يعالج السياق التعليمي/)).toBeNull();
    // It is a thought line, not a card: nothing paints a panel behind it.
    expect(container.querySelector('.rounded-2xl')).toBeNull();
  });

  it('says what it is doing right now, in the same one line', () => {
    render(<ThinkingRow isAr theme={THEME} state="searching" />);
    expect(screen.getAllByText('كوزمو بيدوّر على مصادر…').length).toBeGreaterThan(0);
    expect(screen.queryByText('كوزمو بيفكر…')).toBeNull();
  });

  it('announces the wait to a screen reader', () => {
    render(<ThinkingRow isAr theme={THEME} state="solving" />);
    expect(screen.getByRole('status').textContent).toContain('كوزمو بيحلل السؤال…');
  });
});

describe('the thought line only exists while Cosmo is working', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/pages/AIChat.tsx'), 'utf8');

  it('renders the thinking row whenever a request is in flight and no text has streamed', () => {
    expect(source).toContain('<ThinkingRow isAr={isAr} theme={theme} state={activityState} />');
    // Tool chips do not silence it: a request running tools is still a wait.
    expect(source).not.toContain('liveTools.length > 0 ? null');
  });

  it('swaps it for the streaming row the moment text arrives', () => {
    const analyzing = source.slice(source.indexOf('{/* Streaming or Thinking state */}'));
    const block = analyzing.slice(0, analyzing.indexOf('<AgentPlanRow'));
    expect(block.indexOf('<StreamingRow')).toBeGreaterThan(-1);
    expect(block.indexOf('<StreamingRow')).toBeLessThan(block.indexOf('<ThinkingRow'));
  });
});
