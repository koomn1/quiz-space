import { MiniGameId, MiniGameSession } from '../types';
export type { MiniGameId, MiniGameSession };

/**
 * Computes deterministic integer hash from a date string (e.g. YYYY-MM-DD).
 */
export function hashDateString(dateStr: string): number {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash << 5) - hash + dateStr.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Deterministically shuffles an array using a numeric seed.
 */
export function seededShuffle<T>(array: T[], seed: number): T[] {
  const result = [...array];
  let currentSeed = seed;
  for (let i = result.length - 1; i > 0; i--) {
    currentSeed = (currentSeed * 9301 + 49297) % 233280;
    const rnd = currentSeed / 233280;
    const j = Math.floor(rnd * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Daily allowances configuration per game
 */
export const DAILY_GAME_LIMITS: Record<MiniGameId, number> = {
  secret_word: 3,
  cosmic_match: 3,
  spin_wheel: 1,
};

function getAllowanceStorageKey(userId: string, gameId: MiniGameId, dateKey: string): string {
  return `quiz_minigame_allowance_${userId}_${gameId}_${dateKey}`;
}

const inMemoryStore: Record<string, string> = {};

export function getStorageItem(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {}

  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      const val = (globalThis as any).localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {}

  return inMemoryStore[key] ?? null;
}

export function setStorageItem(key: string, value: string): void {
  inMemoryStore[key] = value;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {}

  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.setItem(key, value);
    }
  } catch {}
}

export function clearGameEngineStorage(): void {
  for (const k of Object.keys(inMemoryStore)) {
    delete inMemoryStore[k];
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  } catch {}
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      (globalThis as any).localStorage.clear();
    }
  } catch {}
}

/**
 * Checks remaining daily plays for a user and game.
 */
export function getDailyGameAllowance(
  userId: string,
  gameId: MiniGameId,
): { remainingPlays: number; maxDailyPlays: number; canPlay: boolean } {
  const maxDailyPlays = DAILY_GAME_LIMITS[gameId] ?? 3;
  const today = new Date().toISOString().split('T')[0];
  const storageKey = getAllowanceStorageKey(userId, gameId, today);
  const raw = getStorageItem(storageKey);

  let playsUsed = 0;
  if (raw) {
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed)) {
      playsUsed = parsed;
    }
  }

  const remainingPlays = Math.max(0, maxDailyPlays - playsUsed);
  return {
    remainingPlays,
    maxDailyPlays,
    canPlay: remainingPlays > 0,
  };
}

/**
 * Records a game session, decrements remaining plays, and returns session summary.
 */
export function recordGamePlay(
  userId: string,
  gameId: MiniGameId,
  score: number,
): MiniGameSession {
  const today = new Date().toISOString().split('T')[0];
  const storageKey = getAllowanceStorageKey(userId, gameId, today);

  let playsUsed = 0;
  const raw = getStorageItem(storageKey);
  if (raw) {
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed)) playsUsed = parsed;
  }
  playsUsed += 1;
  setStorageItem(storageKey, playsUsed.toString());

  // Calculate rewards from score & game
  const rewardCoins = Math.max(10, Math.floor(score * 0.25));
  const rewardXp = Math.max(15, Math.floor(score * 0.4));

  const session: MiniGameSession = {
    id: `session_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    gameId,
    score,
    completed: true,
    rewardCoins,
    rewardXp,
  };

  const sessionsKey = `quiz_minigame_sessions_${userId}`;
  const existingRaw = getStorageItem(sessionsKey);
  const sessions = existingRaw ? JSON.parse(existingRaw) : [];
  sessions.push({ ...session, date: today, recordedAt: new Date().toISOString() });
  setStorageItem(sessionsKey, JSON.stringify(sessions));

  return session;
}

// ---------------------------------------------------------------------------
// Future Compatibility / Task 4 Helpers (Cosmic Match & Daily Spin Wheel)
// ---------------------------------------------------------------------------

export type MemoryCardIcon = 'Star' | 'Trophy' | 'Star' | 'BookOpen' | 'Crown' | 'Flame';

export interface MemoryCard {
  id: string;
  pairId: string;
  label: string;
  icon: MemoryCardIcon;
  matched: boolean;
}

export const MEMORY_CARD_PAIRS: {
  pairId: string;
  label: string;
  icon: MemoryCardIcon;
}[] = [
  { pairId: 'star', label: 'نجم التميز', icon: 'Star' },
  { pairId: 'trophy', label: 'كأس البطولة', icon: 'Trophy' },
  { pairId: 'sparkles', label: 'بريق المعرفة', icon: 'Star' },
  { pairId: 'book', label: 'كتاب الحكمة', icon: 'BookOpen' },
  { pairId: 'crown', label: 'تاج الصدارة', icon: 'Crown' },
  { pairId: 'flame', label: 'شعلة النشاط', icon: 'Flame' },
];

/**
 * Generates 12 memory cards containing 6 matching pairs with QuizSpace educational icons.
 */
export function generateMemoryCards(seed?: number): MemoryCard[] {
  const cards: MemoryCard[] = [];
  MEMORY_CARD_PAIRS.forEach((item, index) => {
    cards.push({
      id: `card_${item.pairId}_a_${index}`,
      pairId: item.pairId,
      label: item.label,
      icon: item.icon,
      matched: false,
    });
    cards.push({
      id: `card_${item.pairId}_b_${index}`,
      pairId: item.pairId,
      label: item.label,
      icon: item.icon,
      matched: false,
    });
  });

  const shuffleSeed = seed !== undefined ? seed : Date.now();
  return seededShuffle(cards, shuffleSeed);
}

export type SpinPrizeType = 'coins' | 'xp' | 'streak_freeze' | 'mystery' | 'multiplier' | 'badge';

export interface SpinPrize {
  id?: string;
  label: string;
  type: SpinPrizeType;
  amount: number;
  description?: string;
}

// Display order of the daily wheel's wedges. Every wedge is payable: coins or XP
// only, so no wedge shows a prize that does nothing. The server holds the same
// table in the same order with weights in public.lucky_wheel_table() and rolls
// the prize there; the wheel only animates to the index the server returns, so
// keep this list and that function in step.
export const SPIN_WHEEL_SEGMENTS: SpinPrize[] = [
  { id: 'prize_1', label: '+10 عملات', type: 'coins', amount: 10, description: '10 عملات كويز سبيس' },
  { id: 'prize_2', label: '+25 XP', type: 'xp', amount: 25, description: '25 نقطة خبرة' },
  { id: 'prize_3', label: '+50 عملة', type: 'coins', amount: 50, description: '50 عملة كويز سبيس' },
  { id: 'prize_4', label: '+40 XP', type: 'xp', amount: 40, description: '40 نقطة خبرة' },
  { id: 'prize_5', label: '+100 XP', type: 'xp', amount: 100, description: '100 نقطة خبرة ممتازة' },
  { id: 'prize_6', label: '+75 عملة', type: 'coins', amount: 75, description: '75 عملة كويز سبيس' },
  { id: 'prize_7', label: '+15 عملة', type: 'coins', amount: 15, description: '15 عملة كويز سبيس' },
  { id: 'prize_8', label: '+60 XP', type: 'xp', amount: 60, description: '60 نقطة خبرة' },
];

/**
 * Determines server-authoritative outcome for daily lucky spin wheel.
 */
export function determineSpinOutcome(
  userId: string,
  dateString?: string,
): { segmentIndex: number; targetAngle: number; prize: SpinPrize } {
  const dateKey = dateString || new Date().toISOString().split('T')[0];
  const seed = hashDateString(`${userId}_${dateKey}_spin`);
  const segmentCount = 8;
  const segmentIndex = seed % segmentCount;
  const segmentAngle = 360 / segmentCount;

  // Add 4-6 full spins (1440 - 2160 deg) plus the center of the winning slice
  const fullRotations = 360 * 5;
  const targetAngle = fullRotations + segmentIndex * segmentAngle + segmentAngle / 2;

  return {
    segmentIndex,
    targetAngle,
    prize: SPIN_WHEEL_SEGMENTS[segmentIndex],
  };
}
