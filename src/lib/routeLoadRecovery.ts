// What to do when a route's code cannot be loaded.
//
// The old behaviour reloaded once, inside a 30 s guard, and showed the "reload to get the latest
// version" screen when that one attempt did not happen. That screen was also shown for every other
// error a route could throw, so a plain network miss or a real bug was dressed up as a platform
// update and a reload could never fix it.
//
// The decision below separates the three cases: a newer build really is deployed (move to it), the
// chunk just could not be fetched (try the import again), or the page's copy of the app is unusable
// (clear the worker and caches once, then give up honestly).

import { hardReload, isChunkLoadError } from './chunkReload';
import {
  APP_BUILD_ID,
  fetchDeployedBuildId,
  hasHardReloaded,
  markHardReloaded,
  reloadToDeployedBuild,
} from './buildVersion';

export type RouteLoadRecovery = 'retry-import' | 'reload-new-build' | 'hard-reload' | 'give-up';

/** Imports tried for one route before the page stops retrying and looks at the build instead. */
export const MAX_IMPORT_ATTEMPTS = 2;

export interface RouteLoadState {
  /** True only for a module/CSS loading failure, never for an error thrown while rendering. */
  isChunkError: boolean;
  /** How many imports of this route have already failed in this page. */
  importAttempts: number;
  /** Whether the server serves a build other than the one this page runs. */
  newBuildDeployed: boolean;
  /** Whether this page already cleared the service worker and caches and reloaded. */
  hardReloadDone: boolean;
}

export function decideRouteLoadRecovery(state: RouteLoadState): RouteLoadRecovery {
  // A route that threw while rendering is not a stale build. Reloading cannot fix it, and calling it
  // a platform update would be a lie the user can never act on.
  if (!state.isChunkError) return 'give-up';
  if (state.newBuildDeployed) return 'reload-new-build';
  if (state.importAttempts < MAX_IMPORT_ATTEMPTS) return 'retry-import';
  if (!state.hardReloadDone) return 'hard-reload';
  return 'give-up';
}

/** Decides and performs the recovery for one failed route import. */
export async function recoverRouteLoad(importAttempts: number): Promise<RouteLoadRecovery> {
  const deployed = await fetchDeployedBuildId();
  const newBuildDeployed = Boolean(deployed && APP_BUILD_ID !== 'dev' && deployed !== APP_BUILD_ID);
  const decision = decideRouteLoadRecovery({
    isChunkError: true,
    importAttempts,
    newBuildDeployed,
    hardReloadDone: hasHardReloaded(),
  });
  if (decision === 'reload-new-build') reloadToDeployedBuild(deployed);
  if (decision === 'hard-reload') {
    markHardReloaded();
    void hardReload();
  }
  return decision;
}

/** True when a failed import should be treated as "this page cannot load that code at all". */
export function isRouteLoadFailure(error: unknown): boolean {
  return isChunkLoadError(error) || Boolean((error as { routeLoadFailed?: boolean } | null)?.routeLoadFailed);
}
