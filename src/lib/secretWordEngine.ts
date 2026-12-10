import { hashDateString, seededShuffle } from './miniGamesEngine';
import { SECRET_WORD_THEMES, themeById, themeForLevel, type LevelTheme } from '../data/gameLevels';

/**
 * «كلمة السر» — a box of scrambled letters.
 *
 * One round is one word. The player reads the clue, then builds the word from
 * the letters in a square box; the box always holds the word's letters plus a
 * few that do not belong, scrambled. Solve it inside the clock and the speed
 * band multiplies the points.
 *
 * The answers and their clues live in the level table (`SECRET_WORD_THEMES`),
 * so a new topic is a row there and nothing here changes.
 */

export interface SecretWordCategory {
  id: string;
  name: string;
  /** Words this topic can ask for, each with the clue that describes it. */
  answers: Array<{ word: string; clue: string }>;
}

export interface SecretWordRound {
  id: string;
  category: string;
  categoryId: string;
  /** 1-based level number, for the header. */
  level: number;
  /** The word the player is building. */
  word: string;
  /** The line above the slots that says what the word means. */
  clue: string;
  /** The box, scrambled: size * size letters, the word's plus decoys. */
  tiles: string[];
  /** Tiles per side. The box is always a square. */
  size: number;
  /** Seconds on the clock for this word. */
  seconds: number;
}

/** The box is 3x3: nine letters fit a 390-wide phone without shrinking the type. */
export const BOX_SIZE = 3;

/** Seconds for one word: five minutes, so the clock is a limit and not a hurry. */
export const ROUND_SECONDS = 300;

/**
 * The clock the points were priced against. The time bonus is a share of this,
 * so a five-minute clock pays exactly what the old 45-second one paid for the
 * same speed: finish with the whole clock left and you get TIME_BONUS_MAX either
 * way, finish with half of it gone and you get half of it. The clock changed,
 * the economy did not.
 */
export const POINTS_CLOCK_SECONDS = 45;

/** The most the clock can add to a word. */
export const TIME_BONUS_MAX = POINTS_CLOCK_SECONDS * 2;

/** Points a hint takes off the round. */
export const HINT_COST_POINTS = 20;

/** A word has to fit the box with room for decoys, and be worth guessing. */
export const MIN_ANSWER_LENGTH = 3;
export const MAX_ANSWER_LENGTH = 6;

/**
 * Decoys come from these letters. They are the plain forms on purpose: a decoy
 * that looks like one of the answer's letters turns a fair guess into a coin
 * flip.
 */
const DECOY_POOL = 'بتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

/** The letters a round can be built from, in the order the level table lists them. */
export function answersFor(theme: LevelTheme): Array<{ word: string; clue: string }> {
  const clues = theme.clues ?? {};
  return Object.keys(clues)
    .filter((word) => word.length >= MIN_ANSWER_LENGTH && word.length <= MAX_ANSWER_LENGTH)
    .map((word) => ({ word, clue: clues[word] }));
}

/** Every topic that can ask a word, with the words it can ask for. */
export const SECRET_WORD_CATEGORIES: SecretWordCategory[] = SECRET_WORD_THEMES.map((theme) => ({
  id: theme.id,
  name: theme.name,
  answers: answersFor(theme),
})).filter((category) => category.answers.length > 0);

/** Points for one word, before the clock and the hints. */
export function wordPoints(word: string): number {
  return word.length * 10;
}

/**
 * Scrambles the word's letters together with decoys until the box is full.
 * Deterministic for a seed, so the same level looks the same on every device,
 * and never handed over already spelled.
 */
export function scrambleTiles(word: string, seed: number): string[] {
  const letters = word.split('');
  const decoyPool = DECOY_POOL.filter((letter) => !letters.includes(letter));
  const wanted = BOX_SIZE * BOX_SIZE - letters.length;
  const decoys = seededShuffle(decoyPool, seed + 11).slice(0, Math.max(0, wanted));
  let tiles = seededShuffle([...letters, ...decoys], seed + 29);

  // The answer must not read straight off the box, top or bottom.
  if (tiles.join('') === word) tiles = [...tiles].reverse();
  if (tiles.slice(0, letters.length).join('') === word) {
    tiles = [...tiles.slice(1), tiles[0]];
  }
  return tiles;
}

/**
 * Builds one round for a date, a slot in the run and (optionally) a topic.
 * Levels cycle through the released topics, and a topic's words are dealt in a
 * fixed shuffled order, so the same level asks the same word on every device
 * and a run walks the deck instead of repeating it.
 */
export function buildSecretWordRound(
  dateString: string,
  levelIndex: number,
  categoryId?: string,
): SecretWordRound {
  const theme =
    (categoryId ? themeById(SECRET_WORD_THEMES, categoryId) : undefined) ??
    themeForLevel(SECRET_WORD_THEMES, levelIndex, dateString);

  const answers = answersFor(theme);
  if (!answers.length) {
    // The level table is the only source of answers; an empty topic is a data bug.
    throw new Error(`No words for the "${theme.id}" topic`);
  }

  const deck = seededShuffle(answers, hashDateString(`${dateString}#kalimet-el-ser#${theme.id}`));
  const pick = deck[Math.abs(levelIndex) % deck.length];
  const seed = hashDateString(`${dateString}#kalimet-el-ser#${levelIndex}#${pick.word}`);

  return {
    id: `${theme.id}-${levelIndex}-${pick.word}`,
    category: theme.name,
    categoryId: theme.id,
    level: levelIndex + 1,
    word: pick.word,
    clue: pick.clue,
    tiles: scrambleTiles(pick.word, seed),
    size: BOX_SIZE,
    seconds: ROUND_SECONDS,
  };
}

/** Points for a finished round: the word, the clock that was left, less the hints. */
export function scoreSecretWordRound(input: {
  word: string;
  solved: boolean;
  secondsLeft: number;
  hintsUsed: number;
  /** The clock this round ran on. Defaults to the round clock. */
  clockSeconds?: number;
}): number {
  if (!input.solved) return 0;
  const clock = Math.max(1, input.clockSeconds ?? ROUND_SECONDS);
  // A share of the clock, not a count of seconds, so the bonus is the same
  // whichever clock the round runs on.
  const share = Math.min(1, Math.max(0, input.secondsLeft / clock));
  const base = wordPoints(input.word) + Math.round(share * TIME_BONUS_MAX);
  const penalty = Math.max(0, input.hintsUsed) * HINT_COST_POINTS;
  return Math.max(0, base - penalty);
}
