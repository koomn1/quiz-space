// A new deploy removes the old hashed JS chunks. A tab opened before the deploy then fails to
// import the next lazy route. Reload once to pick up the new index.html, with a time-based guard so
// a chunk that is genuinely broken can never cause a reload loop.
const RELOAD_KEY = 'quizspace-chunk-reload-at';
const RELOAD_GUARD_MS = 30_000;

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Loading CSS chunk|Unable to preload CSS|ChunkLoadError/i;

export function isChunkLoadError(error: unknown): boolean {
  const message = typeof error === 'string' ? error : (error as { message?: string } | null)?.message || String(error ?? '');
  return CHUNK_ERROR_PATTERN.test(message) || (error as { name?: string } | null)?.name === 'ChunkLoadError';
}

/** Reloads the page with a cache-busting param. Returns false when a reload already happened recently. */
export function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('asset-retry', Date.now().toString());
  window.location.replace(url.toString());
  return true;
}

/** Last resort for the error screen button: drop the service worker and app caches, then reload. */
export async function hardReload(): Promise<void> {
  try {
    const registrations = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((registrations || []).map(registration => registration.unregister()));
    const keys = await window.caches?.keys?.();
    await Promise.all((keys || []).filter(key => key.startsWith('quiz-space-app-')).map(key => window.caches.delete(key)));
  } catch { /* reload anyway */ }
  const url = new URL(window.location.href);
  url.searchParams.set('asset-retry', Date.now().toString());
  window.location.replace(url.toString());
}

export function installChunkReloadHandler(): void {
  window.addEventListener('vite:preloadError', event => {
    if (reloadOnceForNewVersion()) event.preventDefault();
  });
  window.addEventListener('unhandledrejection', event => {
    if (isChunkLoadError(event.reason)) reloadOnceForNewVersion();
  });
}
