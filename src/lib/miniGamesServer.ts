import { supabase } from './supabaseClient';
import { invalidateProfileStats } from './db';
import type { MiniGameId } from '../types';

/**
 * Server-side game plays.
 *
 * A play is a row in public.mini_game_plays. The database sets the day, the
 * daily limit and the reward from the score, pays the coins and the XP into the
 * balance, and hands back what it left behind. Nothing about a play is decided
 * here: the page sends the score and reads what the server did. A refusal is a
 * refusal, never a number the page invented.
 */
export interface GameAllowance {
  remainingPlays: number;
  maxDailyPlays: number;
  canPlay: boolean;
}

export type PlayRefusal = 'daily_limit' | 'unauthenticated' | 'unknown_game' | 'unavailable';

export interface PlayOutcome {
  ok: boolean;
  reason: PlayRefusal | null;
  coinsAwarded: number;
  xpAwarded: number;
  coins: number;
  points: number;
  level: number;
  xp: number;
  allowance: GameAllowance | null;
}

const REFUSED: PlayOutcome = {
  ok: false,
  reason: 'unavailable',
  coinsAwarded: 0,
  xpAwarded: 0,
  coins: 0,
  points: 0,
  level: 1,
  xp: 0,
  allowance: null,
};

function readAllowance(value: unknown): GameAllowance | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const remaining = Number(row.remainingPlays);
  const max = Number(row.maxDailyPlays);
  if (!Number.isFinite(remaining) || !Number.isFinite(max)) return null;
  return {
    remainingPlays: remaining,
    maxDailyPlays: max,
    canPlay: row.canPlay === undefined ? remaining > 0 : Boolean(row.canPlay),
  };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Plays left today for one game, as the database counts them. */
export async function fetchGameAllowance(gameId: MiniGameId): Promise<GameAllowance | null> {
  try {
    const { data, error } = await supabase.rpc('get_mini_game_allowances');
    if (error || !data) return null;
    return readAllowance((data as Record<string, unknown>)[gameId]);
  } catch {
    return null;
  }
}

/**
 * Records a finished run and returns what the server paid for it.
 *
 * Only the score is sent. The day, the limit and the reward belong to the row
 * the database writes, and the coins and XP are already on the balance by the
 * time this resolves.
 */
export async function claimGamePlay(gameId: MiniGameId, score: number): Promise<PlayOutcome> {
  try {
    const { data, error } = await supabase.rpc('claim_mini_game_play', {
      p_game: gameId,
      p_score: Math.max(0, Math.round(Number(score) || 0)),
    });
    if (error) {
      return { ...REFUSED, reason: error.code === 'PGRST301' ? 'unauthenticated' : 'unavailable' };
    }
    if (!data || typeof data !== 'object') return REFUSED;
    const row = data as Record<string, unknown>;
    if (row.ok !== true) {
      const reason = String(row.reason || 'unavailable');
      const known: PlayRefusal[] = ['daily_limit', 'unauthenticated', 'unknown_game'];
      return {
        ...REFUSED,
        reason: known.includes(reason as PlayRefusal) ? (reason as PlayRefusal) : 'unavailable',
        allowance: readAllowance(row.allowance),
      };
    }
    // The server has already paid the coins and the XP into the balance. Every cached copy of the
    // profile is older than that payment, so drop it before anything paints the old chips.
    invalidateProfileStats();
    return {
      ok: true,
      reason: null,
      coinsAwarded: num(row.coins_awarded),
      xpAwarded: num(row.xp_awarded),
      coins: num(row.coins),
      points: num(row.points),
      level: num(row.level) || 1,
      xp: num(row.xp),
      allowance: readAllowance(row.allowance),
    };
  } catch {
    return REFUSED;
  }
}

/** One short Arabic line for a play the server did not pay, or null when it did. */
export function playRefusalNote(reason: PlayRefusal | null): string | null {
  switch (reason) {
    case 'daily_limit':
      return 'خلصت محاولات النهارده من اللعبة دي.';
    case 'unauthenticated':
      return 'سجّل الدخول عشان المكافأة تتحفظ في حسابك.';
    case 'unavailable':
      // The page did not hear back. It cannot claim the play was not recorded or paid: the
      // row and the payout can both have committed before the response was lost.
      return 'تعذّر تأكيد الجولة من السيرفر. راجع رصيدك قبل ما تلعب تاني.';
    default:
      return null;
  }
}
