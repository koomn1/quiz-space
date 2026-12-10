import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isQuizAttemptOpen } from './buildVersion';
import { MAX_IMPORT_ATTEMPTS, decideRouteLoadRecovery, isRouteLoadFailure } from './routeLoadRecovery';

const state = (overrides: Partial<Parameters<typeof decideRouteLoadRecovery>[0]> = {}) => ({
  isChunkError: true,
  importAttempts: 1,
  newBuildDeployed: false,
  reloadedForChunkFailure: false,
  ...overrides,
});

describe('decideRouteLoadRecovery', () => {
  it('never reloads for an error thrown while the route renders', () => {
    expect(decideRouteLoadRecovery(state({ isChunkError: false }))).toBe('give-up');
    expect(decideRouteLoadRecovery(state({ isChunkError: false, newBuildDeployed: true }))).toBe('give-up');
  });

  it('moves to the deployed build when the server has one, before anything else', () => {
    expect(decideRouteLoadRecovery(state({ newBuildDeployed: true }))).toBe('reload-new-build');
    expect(decideRouteLoadRecovery(state({ newBuildDeployed: true, importAttempts: 9 }))).toBe('reload-new-build');
  });

  it('retries the import while attempts remain, so a dropped connection heals itself', () => {
    expect(decideRouteLoadRecovery(state({ importAttempts: 1 }))).toBe('retry-import');
  });

  it('clears the worker and caches once before giving up', () => {
    expect(decideRouteLoadRecovery(state({ importAttempts: MAX_IMPORT_ATTEMPTS }))).toBe('hard-reload');
  });

  it('stops after the cache-clearing reload instead of looping', () => {
    expect(decideRouteLoadRecovery(state({ importAttempts: MAX_IMPORT_ATTEMPTS, reloadedForChunkFailure: true }))).toBe('give-up');
  });

  it('never reloads twice for the same chunk failure, so a broken build cannot loop the page', () => {
    const spent = { importAttempts: MAX_IMPORT_ATTEMPTS, reloadedForChunkFailure: true };
    expect(decideRouteLoadRecovery(state(spent))).toBe('give-up');
    // Even when a deploy is reported: the reload for that build has already happened.
    expect(decideRouteLoadRecovery(state({ ...spent, newBuildDeployed: false }))).toBe('give-up');
  });
});

describe('isRouteLoadFailure', () => {
  it('recognises a chunk that could not be fetched', () => {
    expect(isRouteLoadFailure(new Error('Failed to fetch dynamically imported module: /assets/x.js'))).toBe(true);
  });

  it('recognises a route that gave up after its retries', () => {
    expect(isRouteLoadFailure(Object.assign(new Error('ROUTE_LOAD_FAILED:landing'), { routeLoadFailed: true }))).toBe(true);
  });

  it('does not treat a render fault as a build problem', () => {
    expect(isRouteLoadFailure(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(false);
  });
});

describe('isQuizAttemptOpen', () => {
  it('protects an open quiz attempt from an automatic reload', () => {
    expect(isQuizAttemptOpen('#/quiz/abc123')).toBe(true);
    expect(isQuizAttemptOpen('#/dashboard')).toBe(false);
    expect(isQuizAttemptOpen('#/dashboard/my-quizzes')).toBe(false);
    expect(isQuizAttemptOpen('')).toBe(false);
  });
});

describe('the build watcher is wired into the app', () => {
  it('starts from the entry point', () => {
    const source = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
    expect(source).toContain('startBuildWatcher()');
  });
});
