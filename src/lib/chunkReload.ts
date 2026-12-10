// Chunk loading helpers: recognise a module that could not be fetched, and the last-resort reload
// that drops the service worker and its caches. The decision about what to do with a failure lives
// in routeLoadRecovery.ts.

import {
  reloadToDeployedBuild,
  fetchDeployedBuildId,
  hasReloadedForChunkFailure,
  markReloadedForChunkFailure,
  APP_BUILD_ID,
} from './buildVersion';

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|Loading CSS chunk|Unable to preload CSS|ChunkLoadError|dynamically imported module|Failed to load module script|Expected a JavaScript module script|MIME type of "text\/html"/i;

export function isChunkLoadError(error: unknown): boolean {
  const message = typeof error === 'string' ? error : (error as { message?: string } | null)?.message || String(error ?? '');
  return CHUNK_ERROR_PATTERN.test(message) || (error as { name?: string } | null)?.name === 'ChunkLoadError';
}

/** Drops the service worker and the app caches, so the next load cannot be answered from the dead build. */
async function dropAppCaches(): Promise<void> {
  try {
    const registrations = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((registrations || []).map(registration => registration.unregister()));
    const keys = await window.caches?.keys?.();
    await Promise.all((keys || []).filter(key => key.startsWith('quiz-space-app-')).map(key => window.caches.delete(key)));
  } catch {
    /* the reload below is what matters */
  }
}

/** Last resort for the error screen button: drop the service worker and app caches, then reload. */
export async function hardReload(): Promise<void> {
  await dropAppCaches();
  const url = new URL(window.location.href);
  url.searchParams.set('asset-retry', Date.now().toString());
  window.location.replace(url.toString());
}

/**
 * The one reload a chunk that will not load is allowed.
 *
 * The service worker and the app caches go first: on an installed app those are what would hand the
 * same dead build back. The guard is keyed to the build the page moves to, so after the reload the
 * guard matches the build the page now runs, and a second failure shows the error screen instead of
 * reloading again. Returns false when this page already spent its reload.
 */
export async function recoverFromChunkFailure(deployedBuildId?: string | null): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const buildId = deployedBuildId === undefined ? await fetchDeployedBuildId() : deployedBuildId;
  if (hasReloadedForChunkFailure(buildId)) return false;
  markReloadedForChunkFailure(buildId);
  await dropAppCaches();
  const url = new URL(window.location.href);
  url.searchParams.set('build', buildId || 'unknown');
  window.location.replace(url.toString());
  return true;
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
