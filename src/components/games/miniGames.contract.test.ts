import { describe, expect, it } from 'vitest';
import {
  ArcadeHubModal,
  CosmicMatchGame,
  DailySpinWheel,
  SecretWordGame,
} from './index';

describe('Games Module Exports Contract', () => {
  it('exports SecretWordGame component', () => {
    expect(typeof SecretWordGame).toBe('function');
  });

  it('exports CosmicMatchGame component', () => {
    expect(typeof CosmicMatchGame).toBe('function');
  });

  it('exports DailySpinWheel component', () => {
    expect(typeof DailySpinWheel).toBe('function');
  });

  it('exports ArcadeHubModal component', () => {
    expect(typeof ArcadeHubModal).toBe('function');
  });
});
