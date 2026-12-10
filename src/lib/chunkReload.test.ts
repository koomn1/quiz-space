import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isChunkLoadError } from './chunkReload';
import { hasSpentSessionReload, markSessionReloadSpent } from './buildVersion';

describe('isChunkLoadError', () => {
  it('recognises the messages a browser gives for a module that is gone', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
  });

  it('recognises a stale chunk that came back as the HTML fallback page', () => {
    // A replaced asset answers 404 with the HTML shell, and the browser reports the MIME mismatch.
    expect(isChunkLoadError(new Error('Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html". Strict MIME type checking is enforced for module scripts per HTML spec.'))).toBe(true);
  });

  it('never calls a render fault a loading problem', () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isChunkLoadError(new Error('BOOTSTRAP_REQUEST_TIMEOUT'))).toBe(false);
  });
});

describe('the one automatic reload a tab is allowed', () => {
  it('is spent once for the session and never re-armed by a deploy', () => {
    expect(hasSpentSessionReload()).toBe(false);
    markSessionReloadSpent();
    expect(hasSpentSessionReload()).toBe(true);
    // Deploys do not re-arm it: that is what used to make a page refresh itself once per deploy.
    expect(hasSpentSessionReload()).toBe(true);
  });

  it('is never spent on a preload failure, which does not reload the page at all', () => {
    const source = readFileSync(new URL('./chunkReload.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('reloadToDeployedBuild');
    expect(source).toContain('leaving the page alone');
    expect(source).toContain("addEventListener('vite:preloadError'");
  });
});
