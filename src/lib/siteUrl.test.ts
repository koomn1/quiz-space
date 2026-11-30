import { describe, expect, it } from 'vitest';
import { dashboardHostEntryHash, isPrimaryAppHost } from './siteUrl';

describe('dashboard host entry', () => {
  const h = 'dashboard.quiz-space.live';
  it('lands bare visits in the admin dashboard', () => {
    expect(dashboardHostEntryHash(h, '/', '')).toBe('#/dashboard/admin');
    expect(dashboardHostEntryHash(h, '/', '#/')).toBe('#/dashboard/admin');
    expect(dashboardHostEntryHash(h, '/', '#/dashboard/landing')).toBe('#/dashboard/admin');
  });
  it('keeps deep links and hash routes', () => {
    expect(dashboardHostEntryHash(h, '/', '#/offer/gold-half')).toBeNull();
    expect(dashboardHostEntryHash(h, '/', '#/quiz/abc')).toBeNull();
    expect(dashboardHostEntryHash(h, '/', '#/dashboard/billing')).toBeNull();
    expect(dashboardHostEntryHash(h, '/quiz/abc', '')).toBeNull();
  });
  it('does nothing on other hosts', () => {
    expect(dashboardHostEntryHash('www.quiz-space.live', '/', '')).toBeNull();
    expect(dashboardHostEntryHash('quiz-space.live', '/', '')).toBeNull();
    expect(isPrimaryAppHost(h)).toBe(true);
  });
});
