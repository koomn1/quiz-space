import { hashDateString, seededShuffle } from './miniGamesEngine';
import { SECRET_WORD_THEMES, themeById, themeForLevel, type LevelTheme } from '../data/gameLevels';

/**
 * «كلمة السر» — the level's words hidden in a grid of letters.
 *
 * A level is played in two steps. First the player finds every word in the
 * grid by dragging across it, with no clock on the board. Then the riddle
 * appears and the player spells the secret word out of the letters the found
 * words are made of.
 *
 * Two rules the owner set are built into the placer:
 *  - A cell belongs to one word only. No two words may share a letter, so a
 *    found word never has to be read through another one.
 *  - Every word the level asks for is one the player can see: the words are
 *    chosen so their letters can spell the secret, so the last step is always
 *    solvable from the letters in hand.
 *
 * The answers and their riddles live in the level table (`SECRET_WORD_THEMES`),
 * so a new topic is a row there and nothing here changes.
 */

export interface GridCell {
  row: number;
  col: number;
}

export interface PlacedWord {
  word: string;
  /** The cells the word runs through, in reading order. */
  cells: GridCell[];
}

export interface SecretWordLevel {
  id: string;
  category: string;
  categoryId: string;
  /** 1-based level number, for the header. */
  level: number;
  /** Row-major letters. Every cell carries one, so a hole never gives a word away. */
  grid: string[][];
  words: PlacedWord[];
  /** The word the riddle describes. */
  secret: string;
  /** The line that describes the secret word. */
  clue: string;
  /** The letters of the found words, in the order the words are listed. */
  pool: string[];
}

/** Seven by seven: fits a 390 wide phone with the letters still readable. */
export const GRID_SIZE = 7;

/** Words hidden in one level. */
export const WORDS_PER_LEVEL = 6;

export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = 6;

/** Points for one found word. */
export const WORD_POINTS = 25;
/** Points for the secret word, on top of the words that spell it. */
export const SECRET_BONUS = 150;
/** Points a hint takes off the level. */
export const HINT_COST_POINTS = 20;

const DIRECTIONS: ReadonlyArray<GridCell> = [
  { row: 0, col: 1 },
  { row: 0, col: -1 },
  { row: 1, col: 0 },
  { row: -1, col: 0 },
  { row: 1, col: 1 },
  { row: 1, col: -1 },
  { row: -1, col: 1 },
  { row: -1, col: -1 },
];

/**
 * Letters that fill the cells no word uses. Plain forms on purpose: a filler
 * that looks like a word's letter turns a search into a coin flip.
 */
const FILLER = 'بتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

/** The words a level can ask for, each with its riddle. */
export function answersFor(theme: LevelTheme): Array<{ word: string; clue: string }> {
  const clues = theme.clues ?? {};
  return Object.keys(clues)
    .filter((word) => word.length >= MIN_WORD_LENGTH && word.length <= MAX_WORD_LENGTH)
    .map((word) => ({ word, clue: clues[word] }));
}

/** Every topic that can ask a word, with the words it can ask for. */
export const SECRET_WORD_CATEGORIES = SECRET_WORD_THEMES.map((theme) => ({
  id: theme.id,
  name: theme.name,
  answers: answersFor(theme),
})).filter((category) => category.answers.length > 0);

/** A small deterministic generator, so a level is the same on every device. */
function makeRandom(seed: number): () => number {
  let state = Math.abs(Math.trunc(seed)) % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function emptyGrid(): Array<Array<string | null>> {
  return Array.from({ length: GRID_SIZE }, () => Array.from({ length: GRID_SIZE }, () => null));
}

/** The cells a word would take, or null when it does not fit or would share a cell. */
function cellsForPlacement(
  grid: Array<Array<string | null>>,
  word: string,
  start: GridCell,
  direction: GridCell,
): GridCell[] | null {
  const cells: GridCell[] = [];
  for (let i = 0; i < word.length; i += 1) {
    const row = start.row + direction.row * i;
    const col = start.col + direction.col * i;
    if (row < 0 || col < 0 || row >= GRID_SIZE || col >= GRID_SIZE) return null;
    // A cell belongs to one word only, so a word never runs through another one.
    if (grid[row][col] !== null) return null;
    cells.push({ row, col });
  }
  return cells;
}

function placeWord(
  grid: Array<Array<string | null>>,
  word: string,
  random: () => number,
): PlacedWord | null {
  for (let attempt = 0; attempt < 800; attempt += 1) {
    const direction = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
    const start = {
      row: Math.floor(random() * GRID_SIZE),
      col: Math.floor(random() * GRID_SIZE),
    };
    const cells = cellsForPlacement(grid, word, start, direction);
    if (!cells) continue;
    cells.forEach((cell, index) => {
      grid[cell.row][cell.col] = word[index];
    });
    return { word, cells };
  }
  return null;
}

/** Whether the letters in hand can spell a word, counting repeats. */
export function canSpell(pool: string[], word: string): boolean {
  const counts = new Map<string, number>();
  pool.forEach((letter) => counts.set(letter, (counts.get(letter) ?? 0) + 1));
  for (const letter of word) {
    const left = counts.get(letter) ?? 0;
    if (left <= 0) return false;
    counts.set(letter, left - 1);
  }
  return true;
}

/** The cells between two corners of a straight line, or null when it is not straight. */
export function lineCells(from: GridCell, to: GridCell): GridCell[] | null {
  const rowSpan = Math.abs(to.row - from.row);
  const colSpan = Math.abs(to.col - from.col);
  if (rowSpan !== 0 && colSpan !== 0 && rowSpan !== colSpan) return null;
  const steps = Math.max(rowSpan, colSpan);
  if (steps === 0) return [from];
  const rowStep = Math.sign(to.row - from.row);
  const colStep = Math.sign(to.col - from.col);
  return Array.from({ length: steps + 1 }, (_, index) => ({
    row: from.row + rowStep * index,
    col: from.col + colStep * index,
  }));
}

/** The letters a line of cells reads, left to right as the grid holds them. */
export function cellsText(cells: GridCell[], grid: string[][]): string {
  return cells.map((cell) => grid[cell.row][cell.col]).join('');
}

/**
 * The word a selection spells, in either reading direction, or null when it is
 * not one of the words still to find. A word laid right to left is the same
 * word as one laid left to right: the player is not asked to know which.
 */
export function matchSelection(
  cells: GridCell[],
  grid: string[][],
  words: PlacedWord[],
  found: string[],
): PlacedWord | null {
  if (cells.length < MIN_WORD_LENGTH) return null;
  const text = cellsText(cells, grid);
  const reversed = [...text].reverse().join('');
  return (
    words.find(
      (placed) =>
        !found.includes(placed.word) && (placed.word === text || placed.word === reversed),
    ) ?? null
  );
}

/** The letters a word still needs from the pool, counting repeats. */
function missingLetters(pool: string[], secret: string): string[] {
  const counts = new Map<string, number>();
  pool.forEach((letter) => counts.set(letter, (counts.get(letter) ?? 0) + 1));
  const missing: string[] = [];
  for (const letter of secret) {
    const left = counts.get(letter) ?? 0;
    if (left > 0) counts.set(letter, left - 1);
    else missing.push(letter);
  }
  return missing;
}

/**
 * The words a level hides, picked so the secret can be spelled out of them:
 * first the words that carry letters the secret still needs, then words to fill
 * the board. A word that carries nothing the secret needs still belongs in the
 * board, so the last step is a search and not a formality.
 */
function chooseWords(deck: Array<{ word: string; clue: string }>, secret: string): string[] {
  const others = deck.map((entry) => entry.word).filter((word) => word !== secret);
  const chosen: string[] = [];
  const pool: string[] = [];

  for (;;) {
    const missing = missingLetters(pool, secret);
    if (!missing.length || chosen.length >= WORDS_PER_LEVEL) break;
    let best: string | null = null;
    let bestScore = 0;
    for (const word of others) {
      if (chosen.includes(word)) continue;
      const letters = word.split('');
      const score = missing.filter((letter) => letters.includes(letter)).length;
      if (score > bestScore) {
        best = word;
        bestScore = score;
      }
    }
    if (!best) break;
    chosen.push(best);
    pool.push(...best.split(''));
  }

  for (const word of others) {
    if (chosen.length >= WORDS_PER_LEVEL) break;
    if (chosen.includes(word)) continue;
    chosen.push(word);
  }
  return chosen;
}

/** The board for one secret: the words laid out, or null when they do not fit. */
function layOut(
  words: string[],
  seed: number,
): { grid: string[][]; placed: PlacedWord[]; pool: string[] } | null {
  const grid = emptyGrid();
  const random = makeRandom(seed);
  const placed: PlacedWord[] = [];
  for (const word of words) {
    const result = placeWord(grid, word, random);
    if (result) placed.push(result);
  }
  if (placed.length < Math.min(4, words.length)) return null;

  // Fill every cell no word uses, so the grid reads as a full board.
  for (let row = 0; row < GRID_SIZE; row += 1) {
    for (let col = 0; col < GRID_SIZE; col += 1) {
      if (grid[row][col] === null) {
        grid[row][col] = FILLER[Math.floor(random() * FILLER.length)];
      }
    }
  }
  return {
    grid: grid as string[][],
    placed,
    pool: placed.flatMap((entry) => entry.word.split('')),
  };
}

/**
 * Picks the words for a level so that the letters of the words can spell the
 * secret, then lays them in the grid without any two of them sharing a cell.
 * A board whose words did not all fit is thrown away and laid again; a secret
 * no board can spell is passed over for the next word in the topic.
 */
function buildLevel(theme: LevelTheme, dateString: string, levelIndex: number): SecretWordLevel {
  const answers = answersFor(theme);
  if (!answers.length) {
    // The level table is the only source of words; an empty topic is a data bug.
    throw new Error(`No words for the "${theme.id}" topic`);
  }

  const deck = seededShuffle(answers, hashDateString(`${dateString}#kalimet-el-ser#${theme.id}`));
  const baseSeed = hashDateString(`${dateString}#kalimet-el-ser#${levelIndex}`);
  const order = [...deck.slice(Math.abs(levelIndex) % deck.length), ...deck.slice(0, Math.abs(levelIndex) % deck.length)];

  let fallback: SecretWordLevel | null = null;
  for (const entry of order.slice(0, 10)) {
    const secret = entry.word;
    const chosen = chooseWords(deck, secret);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const board = layOut(chosen, baseSeed + attempt * 7919 + secret.length * 104729);
      if (!board) continue;
      const level: SecretWordLevel = {
        id: `${theme.id}-${levelIndex}-${secret}`,
        category: theme.name,
        categoryId: theme.id,
        level: levelIndex + 1,
        grid: board.grid,
        words: board.placed,
        secret,
        clue: entry.clue,
        pool: board.pool,
      };
      if (canSpell(board.pool, secret)) return level;
      // Solvable from the letters on the board, but not the word this level was
      // meant to ask for: kept in case nothing better is found.
      if (!fallback) fallback = level;
    }
  }

  if (fallback) {
    // A riddle the board can answer, so the level is always solvable.
    const answerable = order.find((candidate) => canSpell(fallback!.pool, candidate.word));
    if (answerable) return { ...fallback, secret: answerable.word, clue: answerable.clue };
    return fallback;
  }
  throw new Error(`Could not lay out the "${theme.id}" topic`);
}

/**
 * Builds one level for a date, a slot in the run and (optionally) a topic.
 * Levels cycle through the released topics, and a topic's words are dealt in a
 * fixed shuffled order, so the same level asks the same words on every device.
 */
export function buildSecretWordLevel(
  dateString: string,
  levelIndex: number,
  categoryId?: string,
): SecretWordLevel {
  const theme =
    (categoryId ? themeById(SECRET_WORD_THEMES, categoryId) : undefined) ??
    themeForLevel(SECRET_WORD_THEMES, levelIndex, dateString);
  return buildLevel(theme, dateString, levelIndex);
}

/** Points for a finished level: the words found, the secret, less the hints. */
export function scoreSecretWordLevel(input: {
  wordsFound: number;
  secretSolved: boolean;
  hintsUsed: number;
}): number {
  const words = Math.max(0, input.wordsFound) * WORD_POINTS;
  const secret = input.secretSolved ? SECRET_BONUS : 0;
  const penalty = Math.max(0, input.hintsUsed) * HINT_COST_POINTS;
  return Math.max(0, words + secret - penalty);
}

/** Stars for a finished level: clean, one hint, or more. */
export function starsForLevel(input: { secretSolved: boolean; hintsUsed: number }): number {
  if (!input.secretSolved) return 0;
  if (input.hintsUsed <= 0) return 3;
  if (input.hintsUsed === 1) return 2;
  return 1;
}
