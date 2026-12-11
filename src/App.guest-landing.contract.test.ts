import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const routesSource = readFileSync(new URL('./app/AppRoutes.tsx', import.meta.url), 'utf8');
const appAndRoutesSource = `${appSource}\n${routesSource}`;
const guestLandingSource = readFileSync(new URL('./pages/GuestLandingPage.tsx', import.meta.url), 'utf8');
const headerSource = readFileSync(new URL('./components/Header.tsx', import.meta.url), 'utf8');

describe('guest landing and authenticated home contract', () => {
  it('renders the standalone guest landing only for unauthenticated visitors', () => {
    expect(appAndRoutesSource).toContain("const LazyGuestLandingPage = lazyWithRetry(() => import('../pages/GuestLandingPage'), 'guest-landing')");
    expect(appAndRoutesSource).toContain("authIsAuthenticated && userId && !userId.startsWith('user-guest') ? (");
    expect(appAndRoutesSource).toContain('<LazyGuestLandingPage');
  });

  it('uses the official brand, the three real app screenshots, and one brand composition on the feature cards', () => {
    expect(guestLandingSource).toContain("import { MainLogo } from '../components/MainLogo'");
    expect(guestLandingSource).toContain("/showcase/landing-card-home-055d85.webp");
    expect(guestLandingSource).toContain("/showcase/landing-card-studio-d5aeca.webp");
    expect(guestLandingSource).toContain("/showcase/landing-card-daily-d2b2a4.webp");
    expect(guestLandingSource).toContain("/showcase/landing-card-rewards-605704.webp");
  });

  it('shows an authenticated account control in the header instead of a login-only experience', () => {
    expect(headerSource).toContain("onClick={() => setTab('profile')}");
    expect(headerSource).toContain("userName || (lang === 'ar' ? 'حسابي' : 'My account')");
  });
});
