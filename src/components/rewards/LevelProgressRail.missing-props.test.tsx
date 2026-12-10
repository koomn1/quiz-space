import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { renderToStaticMarkup } from 'react-dom/server';
import LevelProgressRail from './LevelProgressRail';

describe('LevelProgressRail survives values that never arrived', () => {
  // The dashboard's leaderboard room showed «حدث خطأ غير متوقع في هذه الصفحة» with
  // "Cannot read properties of undefined (reading 'toLocaleString')": the arcade hub passed
  // `currentPoints`/`currentLevel` where this rail reads `points`/`level`, so the rail formatted
  // undefined. A screen must never die because one number is missing.
  it('renders when the caller passes the wrong prop names', () => {
    const wrongProps = { currentLevel: 7, currentPoints: 900, levels: [] } as unknown as Record<string, never>;
    const html = renderToStaticMarkup(<LevelProgressRail {...wrongProps} />);

    expect(html).toContain('data-testid="level-progress-rail"');
    expect(html).toContain('<span dir="ltr">0 / 0</span> نقطة');
  });

  it('renders when points, level and the level records are all absent', () => {
    const html = renderToStaticMarkup(<LevelProgressRail />);

    expect(html).toContain('data-testid="level-progress-rail"');
    expect(html).toContain('<span dir="ltr">0 / 0</span> نقطة');
  });

  it('formats a level whose next level has no minPoints instead of throwing', () => {
    const html = renderToStaticMarkup(
      <LevelProgressRail
        level={4}
        points={250}
        currentLevel={{ level: 4, name: 'Learner', nameAr: 'متعلم', minPoints: 200 }}
        nextLevel={{ level: 5, name: 'Scholar', nameAr: 'عالم', minPoints: undefined as unknown as number }}
        nextVip={{ id: 'gold', name: 'Gold', nameAr: 'ذهبي', minPoints: undefined as unknown as number, pointsMultiplier: undefined as unknown as number, dailyCoinBonus: 0, challengeSlots: 0, color: '#FFD700', sortOrder: 3 }}
      />,
    );

    expect(html).toContain('<span dir="ltr">250 / 250</span> نقطة');
    expect(html).toContain('VIP');
  });

  it('keeps the real numbers when the caller passes them correctly', () => {
    const html = renderToStaticMarkup(
      <LevelProgressRail
        level={5}
        points={1250}
        currentLevel={{ level: 5, name: 'Scholar', nameAr: 'عالم ناشئ', minPoints: 1000 }}
        nextLevel={{ level: 6, name: 'Expert', nameAr: 'خبير معرفي', minPoints: 2000 }}
        vipTier="silver"
      />,
    );

    expect(html).toContain('<span dir="ltr">1,250 / 2,000</span> نقطة');
    expect(html).toContain('750');
  });
});

describe('the rail never invents a level while the summary is unread', () => {
  // The dashboard showed «المستوى 1», «وصلت إلى قمة المستويات!» and «0 / 0 نقطة (100%)» under a
  // wallet card that was still loading, then jumped to المستوى 5 when the read landed. Telling a
  // player they have topped out at level one is worse than showing nothing.

  const fullProps = {
    level: 5,
    points: 1250,
    currentLevel: { level: 5, name: 'Scholar', nameAr: 'عالم ناشئ', minPoints: 1000 },
    nextLevel: { level: 6, name: 'Expert', nameAr: 'خبير معرفي', minPoints: 2000 },
    vipTier: 'silver',
  };

  it('shows placeholders instead of a level while the read is in flight', () => {
    const html = renderToStaticMarkup(<LevelProgressRail {...fullProps} loading />);

    expect(html).toContain('data-testid="level-rail-loading"');
    expect(html).not.toContain('عالم ناشئ');
    expect(html).not.toContain('المستوى 1');
    expect(html).not.toContain('وصلت إلى قمة المستويات');
    expect(html).not.toContain('0 / 0');
    expect(html).not.toContain('100%');
  });

  it('says the level could not be read instead of falling back to level one', () => {
    const html = renderToStaticMarkup(<LevelProgressRail {...fullProps} failed />);

    expect(html).toContain('تعذر قراءة المستوى');
    expect(html).toContain('تعذر قراءة الرصيد');
    expect(html).toContain('— / —');
    expect(html).not.toContain('المستوى 1');
    expect(html).not.toContain('0 / 0');
  });
});

describe('the arcade hub feeds the rail the props it reads', () => {
  it('passes level and points, not currentLevel and currentPoints', async () => {
    const source = await readFile(new URL('./ArcadeHub.tsx', import.meta.url), 'utf8');
    const rail = source.slice(source.indexOf('<LevelProgressRail'), source.indexOf('<LevelProgressRail') + 500);

    expect(rail).toContain('level={');
    expect(rail).toContain('points={');
    expect(rail).not.toContain('currentPoints={');
    expect(rail).not.toContain('levels={');
  });
});
