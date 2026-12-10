import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './chunkReload';
import { hasReloadedForChunkFailure, markReloadedForChunkFailure } from './buildVersion';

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

describe('the one reload allowed for a chunk that will not load', () => {
  it('is spent once per build and then stops', () => {
    expect(hasReloadedForChunkFailure('build-a')).toBe(false);
    markReloadedForChunkFailure('build-a');
    expect(hasReloadedForChunkFailure('build-a')).toBe(true);
    // A later deploy is a different build, so the next deploy can recover the same tab again.
    expect(hasReloadedForChunkFailure('build-b')).toBe(false);
  });
});
