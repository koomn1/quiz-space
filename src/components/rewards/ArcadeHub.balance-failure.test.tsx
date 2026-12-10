import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArcadeHub } from './ArcadeHub';

// The games HUD printed Lv.1 / 0 نقطة / 0 عملة for a whole signed-in session while the
// store on the same page showed the real wallet, because three useState(0) defaults were
// painted whenever the balance read came back empty. A number the screen did not read is
// not zero, so the pills start as a dash and a failed read keeps them there, with a retry.

const source = readFileSync(new URL('./ArcadeHub.tsx', import.meta.url), 'utf8');

describe('the games HUD never paints a balance it did not read', () => {
  it('starts every pill at "unknown" rather than zero', () => {
    const html = renderToStaticMarkup(<ArcadeHub userId="" />);
    expect(html).toContain('Lv.—');
    expect(html).not.toContain('Lv.1');
    expect(html).toMatch(/—<\/span>\s*<span[^>]*>نقطة<\/span>/);
    expect(html).toMatch(/—<\/span>\s*<span[^>]*>عملة<\/span>/);
  });

  it('offers a retry when the read failed instead of leaving three dashes', () => {
    expect(source).toContain('data-testid="games-stats-retry"');
    expect(source).toMatch(/onClick=\{\(\) => setStatsAttempt\(\(n\) => n \+ 1\)\}/);
    // The retry condition grew a second half: a read that succeeds but comes back without the
    // balances is just as unknown as a failed one, so it keeps the dashes and offers the retry too.
    expect(source).toContain('setStatsFailed(!known || !carriesBalances)');
  });

  it('treats a read without the balances as unknown, not as a balance of zero', () => {
    expect(source).toContain("const carriesBalances = typeof stats?.points === 'number' && typeof stats?.coins === 'number'");
    expect(source).toMatch(/if \(known && stats && carriesBalances\)/);
  });

  it('takes the three pills from the one profile read, not from the reward summary', () => {
    expect(source).toContain('playerStatsFromUserStats');
    expect(source).toContain('PLAYER_STATS_UPDATED');
    expect(source).not.toMatch(/sum\?\.points \|\| stats\?\.points/);
    expect(source).not.toMatch(/sum\?\.coins \|\| stats\?\.coins/);
  });
});
