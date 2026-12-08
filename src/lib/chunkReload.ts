// Chunk loading helpers: recognise a module that could not be fetched, and the last-resort reload
// that drops the service worker and its caches. The decision about what to do with a failure lives
// in routeLoadRecovery.ts.

import { reloadToDeployedBuild, fetchDeployedBuildId, APP_BUILD_ID } from './buildVersion';

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Loading CSS chunk|Unable to preload CSS|ChunkLoadError|dynamically imported module/i;

export function isChunkLoadError(error: unknown): boolean {
  const message = typeof error === 'string' ? error : (error as { message?: string } | null)?.message || String(error ?? '');
  return CHUNK_ERROR_PATTERN.test(message) || (error as { name?: string } | null)?.name === 'ChunkLoadError';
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

/**
 * A preload failure that never reaches a route (a CSS chunk, a prefetched module) only means the page
 * is behind a deploy. Move to the deployed build when there is one; otherwise leave it alone, because
 * a failed preload is not a reason to throw the page away.
 */
function followDeployedBuild(): void {
  if (APP_BUILD_ID === 'dev') return;
  void (async () => {
    const deployed = await fetchDeployedBuildId();
    if (deployed && deployed !== APP_BUILD_ID) reloadToDeployedBuild(deployed);
  })();
}

export function installChunkReloadHandler(): void {
  window.addEventListener('vite:preloadError', event => {
    if (!isChunkLoadError((event as unknown as { payload?: unknown }).payload)) return;
    event.preventDefault();
    followDeployedBuild();
  });
  window.addEventListener('unhandledrejection', event => {
    if (isChunkLoadError(event.reason)) followDeployedBuild();
  });
}
