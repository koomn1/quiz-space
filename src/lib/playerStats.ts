/**
 * One source of truth for a player's numbers.
 *
 * Before this module every screen derived its own version of the same figure: the dashboard
 * summed completion scores, the achievements page added badge rewards, the analytics page
 * invented 100 XP per solve, the profile guessed coins from the number of quizzes, and the
 * rewards page printed reward points under an "XP" label. The same person therefore had five
 * different XP totals, two different accuracy figures and two "balances" that were not the same
 * currency.
 *
 * The numbers below are the only ones a screen may display, and each one has exactly one owner:
 *
 *   xp        public.users.xp        (written by every submit path, ranked by get_leaderboard)
 *   level     1-100 progression of xp (lib/levelingSystem, 1,000,000 XP at level 100)
 *   points    user_reward_balances.points  (reward currency: games, gifts, challenges)
 *   coins     user_reward_balances.coins   (reward currency, spent in the store)
 *   solved    number of attempts recorded in public.completions
 *   accuracy  weighted score over every attempt, the same formula public.get_leaderboard uses
 *
 * Points are not XP and are never labelled XP. The rewards ladder level (user_reward_balances.level)
 * is a separate scale with its own name ("مستوى المكافآت"), so it can never be mistaken for the
 * XP level.
 */
import type { QuizCompletion, UserStats } from '../types';
import { getUserLevelInfo, type UserLevelInfo } from './levelingSystem';

/** Fired whenever a balance or an XP award changed, so every screen re-reads the same numbers. */
export const PLAYER_STATS_UPDATED = 'quizspace:player-stats-updated';

export interface PlayerStats {
  userId: string;
  /** public.users.xp - knowledge XP, the only number called XP. */
  xp: number;
  /** 1-100 level derived from xp. */
  level: number;
  levelInfo: UserLevelInfo;
  /** user_reward_balances.points - reward points, never XP. */
  points: number;
  /** user_reward_balances.coins - reward coins. */
  coins: number;
  /** user_reward_balances.level - the rewards ladder, a different scale from the XP level. */
  rewardLevel: number;
  /** Attempts recorded in public.completions. */
  solved: number;
  /** Weighted accuracy over every attempt, or null when nothing was solved yet. */
  accuracy: number | null;
  /** Attempts with every question correct. */
  perfect: number;
  /** Best single attempt, as a percentage. */
  best: number;
  /** Quizzes this player published. */
  created: number;
  /** False when the server had nothing for this player yet. */
  hasData: boolean;
}

export interface CompletionSummary {
  solved: number;
  accuracy: number | null;
  perfect: number;
  best: number;
}

type CompletionLike = Pick<QuizCompletion, 'score' | 'totalQuestions'> & { totalQuestions?: number; total_questions?: number };

function readScore(row: any): number {
  const n = Number(row?.score);
  return Number.isFinite(n) ? n : 0;
}

function readTotal(row: any): number {
  const n = Number(row?.totalQuestions ?? row?.total_questions);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Solved count and accuracy in the one definition the leaderboard uses:
 * solved = every attempt recorded, accuracy = round(100 * sum(score) / sum(total questions)).
 * A mean of per-attempt percentages gives a different answer on the same data (a 2/2 attempt
 * would weigh the same as a 1/100 attempt), which is how the profile and the board ended up
 * disagreeing about one person.
 */
export function summarizeCompletions(rows: CompletionLike[] | null | undefined): CompletionSummary {
  const list = Array.isArray(rows) ? rows : [];
  let score = 0;
  let total = 0;
  let perfect = 0;
  let best = 0;
  for (const row of list) {
    const s = readScore(row);
    const t = readTotal(row);
    if (t <= 0) continue;
    score += s;
    total += t;
    if (s >= t) perfect += 1;
    const pct = Math.round((s / t) * 100);
    if (pct > best) best = pct;
  }
  return {
    solved: list.length,
    accuracy: total > 0 ? Math.round((100 * score) / total) : null,
    perfect,
    best,
  };
}

function toCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function buildPlayerStats(input: {
  userId: string;
  xp?: number | null;
  points?: number | null;
  coins?: number | null;
  rewardLevel?: number | null;
  completions?: CompletionLike[] | null;
  created?: number | null;
}): PlayerStats {
  const xp = toCount(input.xp);
  const levelInfo = getUserLevelInfo(xp);
  const summary = summarizeCompletions(input.completions);
  return {
    userId: input.userId || '',
    xp,
    level: levelInfo.level,
    levelInfo,
    points: toCount(input.points),
    coins: toCount(input.coins),
    rewardLevel: toCount(input.rewardLevel) || 1,
    solved: summary.solved,
    accuracy: summary.accuracy,
    perfect: summary.perfect,
    best: summary.best,
    created: toCount(input.created),
    hasData: xp > 0 || summary.solved > 0 || toCount(input.points) > 0 || toCount(input.coins) > 0,
  };
}

/** The canonical numbers for a profile row that already carries them. */
export function playerStatsFromUserStats(stats: UserStats | null | undefined): PlayerStats | null {
  if (!stats) return null;
  return buildPlayerStats({
    userId: stats.userId,
    xp: stats.xp,
    points: stats.points,
    coins: stats.coins,
    rewardLevel: stats.rewardLevel,
    completions: stats.completions,
    created: Array.isArray(stats.createdQuizzes) ? stats.createdQuizzes.length : 0,
  });
}
