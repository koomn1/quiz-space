import { supabase } from './supabaseClient';
import type { MiniGameId } from '../types';

/**
 * Server-side game plays.
 *
 * The daily allowance and the coin/xp reward used to live in localStorage, so
 * a refresh (or the console) reset the limit and the reward was whatever the
 * page said. Both now come from public.mini_game_plays: the database sets the
 * day, the limit and the reward, and a player can only read or add their own
 * rows. These helpers return null when the server cannot answer, so the caller
 * can fall back to the local counter instead of blocking play.
 */
export interface GameAllowance {
  remainingPlays: number;
  maxDailyPlays: number;
  canPlay: boolean;
}

export interface ServerPlayResult {
  rewardCoins: number;
  rewardXp: number;
  allowance: GameAllowance | null;
}

export async function fetchGameAllowance(gameId: MiniGameId): Promise<GameAllowance | null> {
  try {
    const { data, error } = await supabase.rpc('get_mini_game_allowances');
    if (error || !data) return null;
    const row = (data as Record<string, GameAllowance | undefined>)[gameId];
    if (!row) return null;
    return {
      remainingPlays: row.remainingPlays,
      maxDailyPlays: row.maxDailyPlays,
      canPlay: row.canPlay,
    };
  } catch {
    return null;
  }
}

export async function recordGamePlayServer(
  gameId: MiniGameId,
  score: number,
): Promise<ServerPlayResult | null> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;
    if (!userId) return null;

    // Only the score is sent. The day, the limit and the reward are the
    // database's to decide.
    const { data, error } = await supabase
      .from('mini_game_plays')
      .insert({ user_id: userId, game_id: gameId, score })
      .select('reward_coins, reward_xp')
      .single();
    if (error || !data) return null;

    return {
      rewardCoins: data.reward_coins as number,
      rewardXp: data.reward_xp as number,
      allowance: await fetchGameAllowance(gameId),
    };
  } catch {
    return null;
  }
}
