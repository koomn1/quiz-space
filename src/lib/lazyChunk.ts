// React.lazy for a component chunk that may be gone after a deploy.
//
// Every deploy replaces the whole hashed asset set, so a tab left open across one asks for a chunk
// that no longer exists. A component-level lazy load (the robot guide, the lanyard card, the support
// card) used to fail straight into the route error boundary and stay there, even though a reload
// would have brought the new build. This gives those loads the same recovery the routes have: a
// chunk that will not load reloads the page once onto the deployed build, and anything the module
// throws while it renders is passed straight through, because that is not a loading problem.

import React from 'react';
import { isChunkLoadError } from './chunkReload';
import { MAX_IMPORT_ATTEMPTS, recoverRouteLoad } from './routeLoadRecovery';

export function lazyWithChunkRecovery<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  label: string,
) {
  return React.lazy(async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_IMPORT_ATTEMPTS; attempt += 1) {
      try {
        return await loader();
      } catch (error) {
        lastError = error;
        // An error thrown while the module renders is not a loading problem: the boundary reports it.
        if (!isChunkLoadError(error)) throw error;
        const recovery = await recoverRouteLoad(attempt);
        if (recovery === 'retry-import') {
          // A dropped connection is the usual cause on a phone; one more try often just works.
          await new Promise(resolve => window.setTimeout(resolve, 400 * attempt));
          continue;
        }
        // The page is on its way to a usable build; hold the skeleton until it leaves.
        if (recovery === 'reload-new-build' || recovery === 'hard-reload') {
          return new Promise<never>(() => undefined);
        }
        break;
      }
    }
    const failure = new Error(`CHUNK_LOAD_FAILED:${label}`) as Error & { routeLoadFailed?: boolean; cause?: unknown };
    failure.routeLoadFailed = true;
    failure.cause = lastError;
    throw failure;
  });
}
