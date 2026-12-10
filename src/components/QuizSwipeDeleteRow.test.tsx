// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QuizSwipeDeleteRow } from './QuizSwipeDeleteRow';

beforeAll(() => {
  // jsdom has neither, and the React Bits row measures itself with the first and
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

const renderRow = (collapse: boolean, onCollapsed = vi.fn(), onRequestDelete = vi.fn()) =>
  render(
    <QuizSwipeDeleteRow
      quizId="quiz-1"
      lang="ar"
      collapse={collapse}
      onRequestDelete={onRequestDelete}
      onCollapsed={onCollapsed}
    >
      <div data-testid="card">بطاقة اختبار</div>
    </QuizSwipeDeleteRow>,
  );

describe('QuizSwipeDeleteRow', () => {
  it('keeps the card inside a React Bits swipe row with a delete action', () => {
    const { container } = renderRow(false);
    expect(screen.getByTestId('card')).toBeTruthy();
    const row = container.querySelector('.swipe-row');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('data-phase')).toBe('idle');
    expect(container.textContent).toContain('حذف');
  });

  it('holds the card in place while it collapses, then reports the collapse is over', async () => {
    const onCollapsed = vi.fn();
    const onRequestDelete = vi.fn();
    const { container, rerender } = renderRow(false, onCollapsed, onRequestDelete);

    rerender(
      <QuizSwipeDeleteRow
        quizId="quiz-1"
        lang="ar"
        collapse
        onRequestDelete={onRequestDelete}
        onCollapsed={onCollapsed}
      >
        <div data-testid="card">بطاقة اختبار</div>
      </QuizSwipeDeleteRow>,
    );

    const row = container.querySelector('.swipe-row');
    expect(row?.getAttribute('data-phase')).toBe('committing');
    expect(screen.getByTestId('card')).toBeTruthy();

    await waitFor(() => expect(onCollapsed).toHaveBeenCalledWith('quiz-1'), { timeout: 3000 });
    expect(container.querySelector('.swipe-row')?.getAttribute('data-phase')).toBe('collapsing');
    // A confirmed delete must not turn round and ask for confirmation again.
    expect(onRequestDelete).not.toHaveBeenCalled();
  });
});
