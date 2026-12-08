// Which build this page is running, and which build the server is serving.
//
// Every deploy replaces the whole hashed asset set, so a tab left open across a deploy asks for a
// chunk that no longer exists. The app could only react after that failure, and the recovery was a
// single time-guarded reload that gave up quietly. Knowing the deployed build id lets the tab move
// to the new build on its own, before any route is opened on a dead chunk.

declare const __APP_BUILD_ID__: string | undefined;

export const APP_BUILD_ID: string =
  typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__ ? __APP_BUILD_ID__ : 'dev';

/** How often a visible tab checks whether a newer build was deployed. */
export const BUILD_WATCH_INTERVAL_MS = 5 * 60_000;

const RELOADED_FOR_BUILD_KEY = 'quizspace-reloaded-for-build';
const HARD_RELOAD_KEY = 'quizspace-hard-reload-at';

// sessionStorage is not always writable (blocked cookies, some in-app browsers). The guards still
// have to work there, so every marker also lives in memory for the life of the page.
const memoryMarkers = new Map<string, string>();

function readMarker(key: string): string {
  try {
    const stored = window.sessionStorage.getItem(key);
    if (stored) return stored;
  } catch {
    /* fall through to memory */
  }
  return memoryMarkers.get(key) || '';
}

function writeMarker(key: string, value: string): void {
  memoryMarkers.set(key, value);
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* memory marker is enough for this page */
  }
}

export function appBaseUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/** The build id the server serves right now, or null when it cannot be read. */
export async function fetchDeployedBuildId(): Promise<string | null> {
  try {
    const response = await fetch(`${appBaseUrl()}version.json?ts=${Date.now()}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { buildId?: unknown };
    const buildId = typeof payload?.buildId === 'string' ? payload.buildId.trim() : '';
    return buildId && buildId !== 'dev' ? buildId : null;
  } catch {
    return null;
  }
}

/** True when the server serves a build other than the one this page runs. */
export async function aNewerBuildIsDeployed(): Promise<boolean> {
  if (APP_BUILD_ID === 'dev') return false;
  const deployed = await fetchDeployedBuildId();
  return Boolean(deployed && deployed !== APP_BUILD_ID);
}

/** True while a quiz attempt is open. An automatic reload must never eat an answer sheet. */
export function isQuizAttemptOpen(hash: string = typeof window === 'undefined' ? '' : window.location.hash): boolean {
  return /^#\/?quiz\//i.test((hash || '').trim());
}

/** True while the user has text in a field. An automatic reload must never eat a draft. */
export function isUserTyping(): boolean {
  if (typeof document === 'undefined') return false;
  const element = document.activeElement as (HTMLElement & { type?: string; value?: string }) | null;
  if (!element) return false;
  const tag = element.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !element.isContentEditable) return false;
  if (tag === 'INPUT' && ['button', 'submit', 'checkbox', 'radio', 'file', 'range', 'color', 'reset'].includes(String(element.type || ''))) {
    return false;
  }
  const value = typeof element.value === 'string' ? element.value : element.textContent || '';
  return value.trim().length > 0;
}

/** True once this page has already tried the cache-clearing reload for this build. */
export function hasHardReloaded(): boolean {
  return readMarker(HARD_RELOAD_KEY) === APP_BUILD_ID;
}

export function markHardReloaded(): void {
  writeMarker(HARD_RELOAD_KEY, APP_BUILD_ID);
}

/**
 * Reloads the tab into the deployed build. Returns false when this tab already moved to that build,
 * so a broken build can never turn into a reload loop.
 */
export function reloadToDeployedBuild(buildId: string | null): boolean {
  if (typeof window === 'undefined') return false;
  const marker = buildId || 'unknown';
  if (readMarker(RELOADED_FOR_BUILD_KEY) === marker) return false;
  writeMarker(RELOADED_FOR_BUILD_KEY, marker);
  const url = new URL(window.location.href);
  url.searchParams.set('build', marker);
  window.location.replace(url.toString());
  return true;
}

/**
 * Moves a visible tab to the deployed build by itself. Skipped while a quiz attempt is open or the
 * user is typing, because losing that work is worse than running one build behind for a minute.
 */
export async function adoptDeployedBuildIfAny(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (document.visibilityState !== 'visible') return false;
  if (isQuizAttemptOpen() || isUserTyping()) return false;
  if (APP_BUILD_ID === 'dev') return false;
  const deployed = await fetchDeployedBuildId();
  if (!deployed || deployed === APP_BUILD_ID) return false;
  return reloadToDeployedBuild(deployed);
}

/** Checks for a newer build when the tab becomes visible, regains focus, and every few minutes. */
export function startBuildWatcher(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  // Support can read which build a phone is actually running instead of guessing from a screenshot.
  try {
    document.documentElement.dataset.build = APP_BUILD_ID;
  } catch {
    /* diagnostics only */
  }
  let stopped = false;
  const check = () => {
    if (stopped) return;
    void adoptDeployedBuildIfAny();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', check);
  const interval = window.setInterval(check, BUILD_WATCH_INTERVAL_MS);
  // A tab restored from the background is the exact case this exists for, so check once on load.
  window.setTimeout(check, 1_500);
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', check);
    window.clearInterval(interval);
  };
}
