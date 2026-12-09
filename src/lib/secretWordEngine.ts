import { hashDateString, seededShuffle } from './miniGamesEngine';

/**
 * «كلمة السر» — a word-search grid.
 *
 * Every level is a category with a handful of words hidden in the grid and one
 * secret word. The grid is sized so the cells no listed word uses are exactly
 * the secret word's letters: find every word, and the leftovers spell it.
 */

export interface SecretWordCategory {
  id: string;
  name: string;
  words: string[];
  secrets: string[];
}

export interface SecretWordPlacement {
  word: string;
  /** [row, col] for each letter, in reading order. */
  cells: Array<[number, number]>;
}

export interface SecretWordLevel {
  id: string;
  category: string;
  size: number;
  grid: string[][];
  words: string[];
  secret: string;
  placements: SecretWordPlacement[];
  /** The cells no listed word uses, in row-major order. Their letters spell `secret`. */
  leftover: Array<[number, number]>;
  /** 1-based level number, for the header. */
  level: number;
  /** Category id, for the level's backdrop. */
  categoryId: string;
}

/** Grid side for the last levels. 7x7 keeps 49 cells on a phone without shrinking the letters. */
export const GRID_SIZE = 7;

/**
 * The run's ladder: the board grows once, then the word count climbs to twelve
 * and stays there while the topic keeps changing level after level.
 */
export const LEVEL_LADDER: Array<{ size: number; words: number }> = [
  { size: 6, words: 7 },
  { size: 6, words: 8 },
  { size: 7, words: 9 },
  { size: 7, words: 10 },
  { size: 7, words: 11 },
  { size: 7, words: 12 },
];

/** Board size and word count for a level. Levels past the ladder keep its last step. */
export function planForLevel(levelIndex: number): { size: number; words: number } {
  const step = LEVEL_LADDER[Math.min(Math.max(0, levelIndex), LEVEL_LADDER.length - 1)];
  return { size: step.size, words: step.words };
}

/** The category a level runs on: it changes every level and cycles through all five. */
export function categoryForLevel(levelIndex: number): SecretWordCategory {
  return SECRET_WORD_CATEGORIES[Math.abs(levelIndex) % SECRET_WORD_CATEGORIES.length];
}

/** Points a hint takes off the level's score. */
export const HINT_COST_POINTS = 20;

const DIRECTIONS: Array<[number, number]> = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export const SECRET_WORD_CATEGORIES: SecretWordCategory[] = [
  {
    id: 'fruits',
    name: 'فواكه',
    words: [
      'تفاح',
      'موز',
      'عنب',
      'مانجو',
      'بطيخ',
      'كيوي',
      'رمان',
      'خوخ',
      'برتقال',
      'ليمون',
      'مشمش',
      'تين',
      'جوافة',
      'أناناس',
      'كرز',
      'تمر',
      'جوز',
      'شمام',
      'برقوق',
      'أفوكادو',
    ],
    secrets: ['فراولة', 'يوسفي', 'توت'],
  },
  {
    id: 'animals',
    name: 'حيوانات',
    words: [
      'أسد',
      'نمر',
      'فيل',
      'قرد',
      'زرافة',
      'تمساح',
      'غزال',
      'أرنب',
      'حصان',
      'دلفين',
      'ببغاء',
      'نعامة',
      'ثعبان',
      'خروف',
      'كلب',
      'بطة',
      'ثور',
      'جمل',
      'ضفدع',
      'بطريق',
      'نملة',
      'نحلة',
      'صقر',
      'بومة',
      'حمار',
      'ديك',
    ],
    secrets: ['ضبع', 'فهد', 'سلحفاة'],
  },
  {
    id: 'countries',
    name: 'بلدان عربية',
    words: [
      'مصر',
      'ليبيا',
      'تونس',
      'سوريا',
      'لبنان',
      'عمان',
      'قطر',
      'كويت',
      'بحرين',
      'يمن',
      'سودان',
      'مغرب',
      'جزائر',
      'عراق',
      'إمارات',
      'صومال',
      'جيبوتي',
      'قدس',
    ],
    secrets: ['أردن', 'فلسطين', 'موريتانيا'],
  },
  {
    id: 'science',
    name: 'علوم',
    words: [
      'ذرة',
      'خلية',
      'طاقة',
      'كيمياء',
      'تجربة',
      'كوكب',
      'نجم',
      'مجرة',
      'ضوء',
      'حرارة',
      'أكسجين',
      'معمل',
      'جزيء',
      'فيزياء',
      'عدسة',
      'نواة',
      'ضغط',
      'مختبر',
      'أحماض',
      'تبخر',
    ],
    secrets: ['جاذبية', 'مغناطيس', 'تلسكوب'],
  },
  {
    id: 'arabic',
    name: 'لغة عربية',
    words: [
      'حرف',
      'كلمة',
      'جملة',
      'قصيدة',
      'بلاغة',
      'نحو',
      'معجم',
      'خطاب',
      'رواية',
      'شاعر',
      'قافية',
      'إعراب',
      'مجاز',
      'نثر',
      'أسلوب',
      'خيال',
      'وزن',
      'صرف',
      'إملاء',
      'مثل',
    ],
    secrets: ['تشبيه', 'استعارة', 'مفعول'],
  },
];

/** Points for one found word. */
export function wordPoints(word: string): number {
  return word.length * 10;
}

/**
 * Picks words whose lengths add up to exactly `target`, so the cells left over
 * in the grid are exactly the secret word. Returns null when this category
 * cannot hit the target.
 */
export function pickWordsForTarget(
  pool: string[],
  target: number,
  seed: number,
): string[] | null {
  const words = seededShuffle(pool, seed).sort((a, b) => b.length - a.length);
  const reachable = new Map<number, string[]>();
  reachable.set(0, []);

  for (const word of words) {
    const next = new Map(reachable);
    for (const [sum, picked] of reachable) {
      const total = sum + word.length;
      if (total > target || next.has(total) || picked.includes(word)) continue;
      next.set(total, [...picked, word]);
    }
    reachable.clear();
    next.forEach((value, key) => reachable.set(key, value));
  }

  return reachable.get(target) ?? null;
}

function emptyGrid(size: number): (string | null)[][] {
  return Array.from({ length: size }, () => Array<string | null>(size).fill(null));
}

function cellsFor(
  word: string,
  row: number,
  col: number,
  [dr, dc]: [number, number],
  size: number,
): Array<[number, number]> | null {
  const cells: Array<[number, number]> = [];
  for (let i = 0; i < word.length; i++) {
    const r = row + dr * i;
    const c = col + dc * i;
    if (r < 0 || r >= size || c < 0 || c >= size) return null;
    cells.push([r, c]);
  }
  return cells;
}

/**
 * Lays the words into the grid. Words may cross on a matching letter; a word
 * after the first must touch the letters already on the board, which keeps the
 * board packed instead of scattered.
 */
export function placeWords(
  words: string[],
  size: number,
  seed: number,
): { grid: string[][]; placements: SecretWordPlacement[] } | null {
  const grid = emptyGrid(size);
  const placements: SecretWordPlacement[] = [];
  const ordered = [...words].sort((a, b) => b.length - a.length);
  let random = seed;

  const nextRandom = () => {
    random = (random * 9301 + 49297) % 233280;
    return random / 233280;
  };

  ordered.forEach((word, wordIndex) => {
    let placed: SecretWordPlacement | null = null;

    for (let attempt = 0; attempt < 400 && !placed; attempt++) {
      const direction = DIRECTIONS[Math.floor(nextRandom() * DIRECTIONS.length)];
      const row = Math.floor(nextRandom() * size);
      const col = Math.floor(nextRandom() * size);
      const cells = cellsFor(word, row, col, direction, size);
      if (!cells) continue;

      let crossings = 0;
      let fits = true;
      for (let i = 0; i < cells.length && fits; i++) {
        const [r, c] = cells[i];
        const current = grid[r][c];
        if (current === null) continue;
        if (current !== word[i]) fits = false;
        else crossings += 1;
      }
      if (!fits) continue;
      if (wordIndex > 0 && crossings === 0) continue;

      cells.forEach(([r, c], i) => {
        grid[r][c] = word[i];
      });
      placed = { word, cells };
    }

    if (placed) placements.push(placed);
  });

  if (placements.length !== ordered.length) return null;
  return { grid: grid as string[][], placements };
}

function leftoverCells(grid: string[][], size: number): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === null) cells.push([r, c]);
    }
  }
  return cells;
}

/**
 * Packs words into the grid and stops the moment the free cells are exactly the
 * secret word's length. Placing a word at a crossing uses fewer cells than its
 * length, so the free count is what decides when the board is full.
 */
export function packLevel(
  words: string[],
  size: number,
  secretLength: number,
  seed: number,
  maxWords = 12,
): { grid: string[][]; placements: SecretWordPlacement[]; leftover: Array<[number, number]> } | null {
  const grid = emptyGrid(size);
  const placements: SecretWordPlacement[] = [];
  const order = seededShuffle(words, seed).sort((a, b) => b.length - a.length);
  let random = seed + 7;
  const nextRandom = () => {
    random = (random * 9301 + 49297) % 233280;
    return random / 233280;
  };

  const freeCount = () =>
    grid.reduce((total, row) => total + row.filter((cell) => cell === null).length, 0);

  for (const word of order) {
    if (placements.length >= maxWords) break;
    const candidates: Array<{ cells: Array<[number, number]>; crossings: number }> = [];

    for (const direction of DIRECTIONS) {
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          const cells = cellsFor(word, row, col, direction, size);
          if (!cells) continue;
          let crossings = 0;
          let fits = true;
          for (let i = 0; i < cells.length && fits; i++) {
            const [r, c] = cells[i];
            const current = grid[r][c];
            if (current === null) continue;
            if (current !== word[i]) fits = false;
            else crossings += 1;
          }
          if (!fits) continue;
          if (crossings === word.length) continue; // already on the board
          candidates.push({ cells, crossings });
        }
      }
    }

    // Prefer a placement that keeps enough room for the secret, and cross an
    // existing letter when the board is no longer empty.
    const viable = candidates.filter((candidate) => {
      const after = freeCount() - (word.length - candidate.crossings);
      return after >= secretLength;
    });
    const crossing = viable.filter((candidate) => candidate.crossings > 0);
    const pool = crossing.length > 0 ? crossing : viable;
    if (pool.length === 0) continue;

    const pick = pool[Math.floor(nextRandom() * pool.length)];
    pick.cells.forEach(([r, c], i) => {
      grid[r][c] = word[i];
    });
    placements.push({ word, cells: pick.cells });

    if (freeCount() === secretLength) {
      return { grid: grid as string[][], placements, leftover: leftoverCells(grid, size) };
    }
  }

  return null;
}

/** Builds one level for a date, a category and a slot in the run. */
export function buildSecretWordLevel(
  dateString: string,
  levelIndex: number,
  categoryId?: string,
): SecretWordLevel {
  const seed = hashDateString(`${dateString}#kalimet-el-ser#${levelIndex}`);
  const plan = planForLevel(levelIndex);
  const categories = categoryId
    ? SECRET_WORD_CATEGORIES.filter((c) => c.id === categoryId)
    : [categoryForLevel(levelIndex)];

  for (const category of categories) {
    const secrets = seededShuffle(category.secrets, seed + 3);
    for (const secret of secrets) {
      const pool = category.words.filter((word) => word !== secret && word.length < plan.size);
      for (let attempt = 0; attempt < 160; attempt++) {
        const packed = packLevel(pool, plan.size, secret.length, seed + attempt * 977, plan.words);
        if (!packed || packed.placements.length !== plan.words) continue;

        const grid = packed.grid.map((row) => [...row]);
        packed.leftover.forEach(([r, c], i) => {
          grid[r][c] = secret[i];
        });

        return {
          id: `${category.id}-${levelIndex}-${secret}`,
          category: category.name,
          categoryId: category.id,
          level: levelIndex + 1,
          size: plan.size,
          grid,
          words: packed.placements.map((p) => p.word),
          secret,
          placements: packed.placements,
          leftover: packed.leftover,
        };
      }
    }
  }

  // Every level above should resolve; this is the honest fallback.
  throw new Error(`No level could be built for ${dateString}#${levelIndex}`);
}

/** The cells a word occupies, in reading order. */
export function wordCells(level: SecretWordLevel, word: string): Array<[number, number]> {
  return level.placements.find((p) => p.word === word)?.cells ?? [];
}

/** True when two cells are the same cell. */
export function sameCell(a: [number, number] | null, b: [number, number] | null): boolean {
  return !!a && !!b && a[0] === b[0] && a[1] === b[1];
}

/**
 * Which listed word the two tapped cells select, if any. A word is selected by
 * its two ends, in either order.
 */
export function wordBetween(
  level: SecretWordLevel,
  from: [number, number],
  to: [number, number],
): string | null {
  for (const placement of level.placements) {
    const first = placement.cells[0];
    const last = placement.cells[placement.cells.length - 1];
    if (
      (sameCell(first, from) && sameCell(last, to)) ||
      (sameCell(first, to) && sameCell(last, from))
    ) {
      return placement.word;
    }
  }
  return null;
}

/** Points for a finished level. */
export function scoreSecretWordLevel(input: {
  wordsFound: number;
  secondsLeft: number;
  hintsUsed: number;
  solvedSecret: boolean;
}): number {
  const base = input.wordsFound * 25;
  const timeBonus = Math.round(Math.max(0, input.secondsLeft) * 2);
  const hintPenalty = Math.max(0, input.hintsUsed) * HINT_COST_POINTS;
  const secretBonus = input.solvedSecret ? 150 : 0;
  return Math.max(0, base + timeBonus + secretBonus - hintPenalty);
}

export interface SecretWordRunSummary {
  totalScore: number;
  levelsCleared: number;
  coins: number;
  xp: number;
}

/** Turns a finished run into the coins and XP the arcade pays out. */
export function summarizeSecretWordRun(
  totalScore: number,
  levelsCleared: number,
): SecretWordRunSummary {
  const score = Math.max(0, Math.round(totalScore));
  return {
    totalScore: score,
    levelsCleared: Math.max(0, levelsCleared),
    coins: Math.min(90, Math.max(10, Math.round(score / 10))),
    xp: Math.min(180, Math.max(20, Math.round(score / 4))),
  };
}

/** Seconds on the clock for one level. */
export const LEVEL_SECONDS = 120;
