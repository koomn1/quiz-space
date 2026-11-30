/**
 * Canonical site origin. The app now lives on the custom domain
 * quiz-space.live; quiz-space-app.pages.dev stays as the legacy alias.
 */
export const SITE_URL = 'https://www.quiz-space.live';
export const SITE_HOST = 'quiz-space.live';

const PRIMARY_HOSTS = new Set([
  SITE_HOST,
  `www.${SITE_HOST}`,
  `dashboard.${SITE_HOST}`,
  'quiz-space-app.pages.dev',
]);

export function isPrimaryAppHost(hostname: string): boolean {
  return PRIMARY_HOSTS.has(hostname.toLowerCase());
}

export const DASHBOARD_HOST = `dashboard.${SITE_HOST}`;

export function isDashboardHost(hostname: string): boolean {
  return hostname.toLowerCase() === DASHBOARD_HOST;
}

/**
 * On dashboard.quiz-space.live a bare visit (no route, or the landing route) lands in the admin dashboard.
 * Any explicit route (deep link, #/offer/<slug>, #/quiz/<id>, ...) is left alone. Returns the hash to set, or null.
 */
export function dashboardHostEntryHash(hostname: string, pathname: string, hash: string): string | null {
  if (!isDashboardHost(hostname)) return null;
  const path = pathname.replace(/\/+$/, '');
  if (path !== '') return null;
  const clean = hash.replace(/^#\/?/, '').split('?')[0].replace(/\/+$/, '');
  if (clean === '' || clean === 'dashboard' || clean === 'dashboard/landing') return '#/dashboard/admin';
  return null;
}

/** Origin OAuth should return to: the dashboard host stays on itself, every other host uses the canonical site. */
export function oauthReturnOrigin(hostname: string): string {
  return isDashboardHost(hostname) ? `https://${DASHBOARD_HOST}` : SITE_URL;
}
