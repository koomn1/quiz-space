import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The daily quiz card asked the database for its slot every 5 seconds for as long as it was mounted,
// and each read brought a session check with it: about 1,440 requests an hour from one card that is
// usually showing a countdown. The slot only changes when a generation runs, so the fast poll belongs
// to that window alone. This test is a contract on the card's polling, because rendering the card
// needs a live session and a full auth context that a unit test cannot honestly provide.
const source = readFileSync(new URL('./DailyQuizCard.tsx', import.meta.url), 'utf8');

describe('the daily quiz card polling', () => {
  it('no longer runs a flat five second interval', () => {
    expect(source).not.toMatch(/setInterval\(\s*sync\s*,\s*5_?000\s*\)/);
  });

  it('polls through useVisibilityPolling, which stops while the tab is hidden', () => {
    expect(source).toContain('useVisibilityPolling(pollSlot,');
    expect(source).toContain("import { useVisibilityPolling } from '../hooks/useVisibilityPolling';");
  });

  it('keeps the five second poll for a running generation and a slow one for an idle card', () => {
    const call = source.match(/useVisibilityPolling\(pollSlot,\s*([^)]+)\)/);
    expect(call).toBeTruthy();
    const interval = (call as RegExpMatchArray)[1];
    expect(interval).toMatch(/isGenerating\s*\?\s*5_000\s*:\s*45_000/);
  });
});
