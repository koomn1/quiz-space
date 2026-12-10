import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The suspension check asks the database who this account is every 30 seconds, and it used to do it
// from a bare interval that never stopped: a tab left in the background kept asking all night. It
// now runs through the app's visibility-aware poll, so it stops while the tab is hidden and fires on
// the visibility change when it comes back. This is a source contract because mounting AuthProvider
// in a unit test would mean faking a live Supabase session, and a fake session would not tell us
// anything about what the real boot does.
const source = readFileSync(new URL('./AuthContext.tsx', import.meta.url), 'utf8');

describe('the suspension check polling', () => {
  it('does not run on a bare interval that ignores visibility', () => {
    expect(source).not.toMatch(/setInterval\([^)]*runSuspensionCheck/);
    expect(source).not.toMatch(/const suspensionCheck = window\.setInterval/);
  });

  it('runs through useVisibilityPolling at 30 seconds', () => {
    expect(source).toContain("import { useVisibilityPolling } from '../hooks/useVisibilityPolling';");
    expect(source).toContain('useVisibilityPolling(runSuspensionCheck, 30_000)');
  });

  it('keeps a focus check for the case where no visibility change fires', () => {
    expect(source).toMatch(/window\.addEventListener\('focus', onFocus\)/);
    expect(source).toMatch(/document\.visibilityState === 'visible'/);
  });
});
