import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { Check, KeyRound, Lightbulb, RotateCcw, Star, Trophy, X } from 'lucide-react';
import { claimGamePlay, fetchGameAllowance, playRefusalNote, type GameAllowance, type PlayOutcome } from '../../lib/miniGamesServer';
import { SECRET_WORD_THEMES, themeById, type LevelPalette } from '../../data/gameLevels';
import {
  buildSecretWordLevel,
  HINT_COST_POINTS,
  lineCells,
  matchSelection,
  scoreSecretWordLevel,
  starsForLevel,
  WORD_POINTS,
  type GridCell,
  type SecretWordLevel,
} from '../../lib/secretWordGrid';
import { playNotificationSound } from '../../lib/sound';
import { STAR_COIN_RATE, starsToCoins } from '../../lib/secretWordStars';

export interface SecretWordGameProps {
  onClose?: () => void;
  onComplete?: (rewards: { coins: number; xp: number }) => void;
  userId?: string;
  initialDate?: string;
  /** Which level of the day to open. */
  levelIndex?: number;
  className?: string;
}

type Phase = 'find' | 'secret' | 'done';

/** The backdrop behind a level, one look per topic, so a level opens like a game screen. */
const backdropFor = (categoryId: string): LevelPalette =>
  themeById(SECRET_WORD_THEMES, categoryId)?.palette ?? DEFAULT_PALETTE;

const DEFAULT_PALETTE: LevelPalette = {
  top: 'rgba(42,195,187,0.34)',
  bottom: 'rgba(0,116,114,0.26)',
  dots: 'rgba(42,195,187,0.45)',
  blobs: ['#2AC3BB', '#007472', '#FBDFC7'],
};

/**
 * One solid colour per word, so a found word reads as one stroke. Kept away from
 * the site's teal so a found word never looks like the board's own light.
 */
const WORD_COLORS = ['#EE8361', '#F2B84B', '#D98CA6', '#8FD3C7', '#FBDFC7', '#7FA8C9'];

/**
 * The stars calls load on demand: the game does not need the database client to
 * draw a level, and a build without the stars functions still plays.
 */
async function awardStars(level: number, stars: number) {
  try {
    const { awardGameStars } = await import('../../lib/db');
    return await awardGameStars('secret_word', level, stars);
  } catch {
    return null;
  }
}

async function convertStars(stars: number) {
  try {
    const { exchangeStarsForCoins } = await import('../../lib/db');
    return await exchangeStarsForCoins(stars);
  } catch {
    return null;
  }
}

/**
 * «كلمة السر» — the level's words hidden in a grid of letters.
 *
 * No clock, and no guessing. The player drags across the board to find every
 * word the level asks for; a cell belongs to one word only, so no word has to be
 * read through another. When the last word is found the riddle appears, and the
 * secret word is spelled out of the letters those words are made of.
 */
export const SecretWordGame: React.FC<SecretWordGameProps> = ({
  onClose,
  onComplete,
  userId = 'guest-player',
  initialDate,
  levelIndex = 0,
  className = '',
}) => {
  const [levelNumber, setLevelNumber] = useState(levelIndex);
  const level: SecretWordLevel = useMemo(
    () => buildSecretWordLevel(initialDate ?? new Date().toISOString().slice(0, 10), levelNumber),
    [initialDate, levelNumber],
  );

  const [phase, setPhase] = useState<Phase>('find');
  const [found, setFound] = useState<string[]>([]);
  /** The line under the finger while a word is being dragged. */
  const [drag, setDrag] = useState<GridCell[] | null>(null);
  /** One word's cells, pulsed by the hint. */
  const [hinted, setHinted] = useState<GridCell[] | null>(null);
  /**
   * The stroke under the finger, in the board's own pixels: the letters are being
   * pulled together, not boxed in, so the run is drawn as a line through their
   * middles that follows the hand.
   */
  const [trail, setTrail] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [secretSlots, setSecretSlots] = useState<Array<number | null>>([]);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [wrongAttempt, setWrongAttempt] = useState(false);
  const [solved, setSolved] = useState(false);
  const [levelScore, setLevelScore] = useState(0);
  const [runScore, setRunScore] = useState(0);
  const [cleared, setCleared] = useState(0);
  const [levelStars, setLevelStars] = useState(0);
  /** What the database paid for the last finished level, or why it paid nothing. */
  const [paid, setPaid] = useState<PlayOutcome | null>(null);
  const [claimPending, setClaimPending] = useState(false);
  const [refusalNote, setRefusalNote] = useState<string | null>(null);
  const [starBank, setStarBank] = useState<number | null>(null);
  const [exchangeNote, setExchangeNote] = useState<string | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [allowance, setAllowance] = useState<GameAllowance | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const startCell = useRef<GridCell | null>(null);
  const dragCells = useRef<GridCell[] | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const finishedRef = useRef(false);
  /** True once a word is found, so a late progress read never swaps the board. */
  const playedRef = useRef(false);

  // A new level starts with an empty board and no riddle. The run's score and the
  // number of levels cleared carry over.
  useEffect(() => {
    finishedRef.current = false;
    playedRef.current = false;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPhase('find');
    setFound([]);
    setDrag(null);
    setHinted(null);
    setSecretSlots(level.secret.split('').map(() => null));
    setHintsUsed(0);
    setWrongAttempt(false);
    setSolved(false);
    setLevelScore(0);
    setPaid(null);
    setClaimPending(false);
    setRefusalNote(null);
    setLevelStars(0);
    setStarBank(null);
    setExchangeNote(null);
  }, [level]);

  // The server knows how many plays are left today; the local counter is only
  // the instant answer while that request is in flight.
  useEffect(() => {
    let alive = true;
    fetchGameAllowance('secret_word').then((serverAllowance) => {
      if (alive && serverAllowance) setAllowance(serverAllowance);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  // Where the account left off. A cleared level already paid stars into the
  // account, so the next level the member has not cleared is the one that opens,
  // on any device. Until the read answers, level one is what shows; a level
  // handed in by the caller (the harness, a link) is never overridden, and a read
  // that lands after the player has started leaves the board alone.
  useEffect(() => {
    if (levelIndex > 0) return;
    let alive = true;
    void import('../../lib/db')
      .then(({ getGameProgress }) => getGameProgress('secret_word'))
      .then((progress) => {
        if (!alive || !progress || playedRef.current) return;
        if (progress.clearedLevels > 0) setLevelNumber(progress.clearedLevels);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [levelIndex, userId]);

  useEffect(() => {
    return () => {
      timers.current.forEach(clearTimeout);
    };
  }, []);

  // The board no longer drifts colour behind itself: the surface is the games' own
  // teal with one soft light at the top, so nothing moves behind the letters the
  // player is reading.

  const finishLevel = useCallback(
    (didSolve: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;

      const score = scoreSecretWordLevel({
        wordsFound: found.length,
        secretSolved: didSolve,
        hintsUsed,
      });
      const earnedStars = starsForLevel({ secretSolved: didSolve, hintsUsed });

      setSolved(didSolve);
      setLevelScore(score);
      setLevelStars(earnedStars);
      setPhase('done');
      setStarBank(null);
      if (didSolve) {
        setRunScore((prev) => prev + score);
        setCleared((prev) => prev + 1);
      }

      // One finished level is one play. The score is the only thing this page
      // sends: the database records the play, pays the coins and the XP, and
      // hands back what it left behind. Nothing is added or counted here.
      setPaid(null);
      setRefusalNote(null);
      setClaimPending(true);
      void claimGamePlay('secret_word', score).then((outcome) => {
        setClaimPending(false);
        setPaid(outcome);
        if (outcome.allowance) setAllowance(outcome.allowance);
        if (!outcome.ok) {
          setRefusalNote(playRefusalNote(outcome.reason));
          setLevelStars(0);
        }
        if (outcome.ok && didSolve) {
          awardStars(level.level, earnedStars)
            .then((bank) => setStarBank(bank ? bank.totalStars : null))
            .catch(() => setStarBank(null));
        }
        onComplete?.({ coins: outcome.coinsAwarded, xp: outcome.xpAwarded });
      });

      try {
        if (didSolve) {
          playNotificationSound('success');
          timers.current.push(
            setTimeout(() => {
              confetti({
                particleCount: 110,
                spread: 80,
                origin: { y: 0.6 },
                colors: ['#007472', '#2AC3BB', '#EE8361', '#FCF6EE', '#FBDFC7'],
              });
            }, 420),
          );
        } else {
          playNotificationSound('delete');
        }
      } catch {}
    },
    [found.length, hintsUsed, level.level, onComplete],
  );

  const commitSelection = useCallback(
    (cells: GridCell[]) => {
      if (phase !== 'find') return;
      const match = matchSelection(cells, level.grid, level.words, found);
      if (!match) return;
      playedRef.current = true;
      const next = [...found, match.word];
      setFound(next);
      try {
        playNotificationSound('success');
      } catch {}
      if (next.length === level.words.length) {
        // Every word is found: the riddle is what the level was for.
        timers.current.push(setTimeout(() => setPhase('secret'), 720));
      }
    },
    [found, level.grid, level.words, phase],
  );

  /** The cell under a pointer, from the grid's own cells. */
  const cellFromPoint = (x: number, y: number): GridCell | null => {
    const element = document.elementFromPoint(x, y) as HTMLElement | null;
    const node = element?.closest<HTMLElement>('[data-cell]');
    if (!node) return null;
    const [row, col] = (node.dataset.cell ?? '').split('-').map(Number);
    if (!Number.isFinite(row) || !Number.isFinite(col)) return null;
    return { row, col };
  };

  /** Where a cell's middle sits inside the board, for the stroke under the finger. */
  const cellPoint = (cell: GridCell): { x: number; y: number } | null => {
    const board = gridRef.current;
    const node = board?.querySelector<HTMLElement>(`[data-cell="${cell.row}-${cell.col}"]`);
    if (!board || !node) return null;
    const boardBox = board.getBoundingClientRect();
    const cellBox = node.getBoundingClientRect();
    return {
      x: cellBox.left - boardBox.left + cellBox.width / 2,
      y: cellBox.top - boardBox.top + cellBox.height / 2,
    };
  };

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'find') return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    startCell.current = cell;
    dragCells.current = [cell];
    setDrag([cell]);
    const point = cellPoint(cell);
    setTrail(point ? { x1: point.x, y1: point.y, x2: point.x, y2: point.y } : null);
    try {
      playNotificationSound('tap');
    } catch {}
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = startCell.current;
    if (!start) return;
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) return;
    const line = lineCells(start, cell);
    if (!line) return;
    dragCells.current = line;
    setDrag(line);
    const from = cellPoint(start);
    const to = cellPoint(cell);
    if (from && to) setTrail({ x1: from.x, y1: from.y, x2: to.x, y2: to.y });
  };

  const endDrag = () => {
    const start = startCell.current;
    const selection = dragCells.current;
    startCell.current = null;
    dragCells.current = null;
    setDrag(null);
    setTrail(null);
    if (!start || !selection) return;
    commitSelection(selection);
  };

  /** A word already found, so the board can colour its cells. */
  const wordAt = (row: number, col: number): string | null => {
    const placed = level.words.find(
      (entry) =>
        found.includes(entry.word) &&
        entry.cells.some((cell) => cell.row === row && cell.col === col),
    );
    return placed?.word ?? null;
  };

  const isSelected = (row: number, col: number) =>
    Boolean(drag?.some((cell) => cell.row === row && cell.col === col));

  const isHinted = (row: number, col: number) =>
    Boolean(hinted?.some((cell) => cell.row === row && cell.col === col));

  /** The hint shows one word the player has not found yet, and costs points. */
  const handleHint = () => {
    if (phase !== 'find') return;
    const remaining = level.words.find((entry) => !found.includes(entry.word));
    if (!remaining) return;
    playedRef.current = true;
    setHintsUsed((prev) => prev + 1);
    setHinted(remaining.cells);
    try {
      playNotificationSound('chime');
    } catch {}
    timers.current.push(setTimeout(() => setHinted(null), 1600));
  };

  const usedPool = secretSlots.filter((index): index is number => index !== null);
  const canPlaceLetter = phase === 'secret' && usedPool.length < level.secret.length;

  const placeLetter = (index: number) => {
    if (!canPlaceLetter || usedPool.includes(index)) return;
    const slot = secretSlots.findIndex((value) => value === null);
    if (slot < 0) return;
    const next = [...secretSlots];
    next[slot] = index;
    setSecretSlots(next);
    try {
      playNotificationSound('tap');
    } catch {}

    if (next.every((value) => value !== null)) {
      const built = next.map((poolIndex) => level.pool[poolIndex as number]).join('');
      if (built === level.secret) {
        finishLevel(true);
        return;
      }
      setWrongAttempt(true);
      if (gridRef.current) {
        gsap.fromTo(gridRef.current, { x: 0 }, { x: 5, duration: 0.06, repeat: 4, yoyo: true, clearProps: 'x', ease: 'power1.inOut' });
      }
      try {
        playNotificationSound('delete');
      } catch {}
      timers.current.push(
        setTimeout(() => {
          setSecretSlots(level.secret.split('').map(() => null));
          setWrongAttempt(false);
        }, 620),
      );
    }
  };

  const takeBack = (slot: number) => {
    if (phase !== 'secret') return;
    setSecretSlots((prev) => prev.map((value, index) => (index >= slot ? null : value)));
  };

  const startLevel = (next: number) => setLevelNumber(next);

  const handleExchange = async () => {
    if (starBank === null || starBank < 1 || exchanging) return;
    setExchanging(true);
    const result = await convertStars(starBank);
    setExchanging(false);
    if (!result) {
      setExchangeNote('المحاولة مش متاحة دلوقتي');
      return;
    }
    setStarBank(result.starsLeft);
    setExchangeNote(`اتحوّلت لـ${result.coinsAwarded} عملة`);
    try {
      playNotificationSound('chime');
    } catch {}
  };

  const backdrop = backdropFor(level.categoryId);
  const remaining = level.words.length - found.length;
  const progress = level.words.length ? found.length / level.words.length : 0;

  return (
    <div
      ref={cardRef}
      dir="rtl"
      data-testid="secret-word-game"
      data-level={level.level}
      className={`relative mx-auto w-full max-w-md overflow-hidden rounded-[28px] font-['Cairo',sans-serif] text-[#FCF6EE] shadow-[0_24px_70px_rgba(0,0,0,0.55)] ring-1 ring-[#2AC3BB]/25 ${className}`}
      style={{ background: 'linear-gradient(168deg, #0a2b2a 0%, #05201f 54%, #031717 100%)' }}
    >
      {/* The topic keeps one soft light at the top of the card, the way the arcade's own
          cards carry their game's colour, and the surface under it stays the games'
          deep teal in both themes instead of becoming the topic's gradient. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(78% 42% at 88% -14%, ${backdrop.blobs[0]}3d, rgba(3,23,23,0) 70%)`,
        }}
      />

      <div className="relative px-4 pt-4 pb-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#007472] text-[#FBDFC7] ring-1 ring-[#2AC3BB]/40">
              <KeyRound className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <h2 className="text-[17px] font-black leading-tight">كلمة السر</h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق اللعبة"
              className="rounded-xl bg-white/10 p-1.5 text-[#FCF6EE] ring-1 ring-white/20 transition-colors hover:bg-white/20"
            >
              <X className="h-4 w-4" strokeWidth={2.6} />
            </button>
          )}
        </div>

        {/* The level's own line: the chip and the topic each keep their space. */}
        <p
          className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]"
          data-testid="sw-round-line"
        >
          <span
            data-testid="sw-level"
            className="shrink-0 rounded-md bg-[#2AC3BB]/15 px-1.5 py-0.5 font-black text-[#2AC3BB]"
          >
            المستوى {level.level}
          </span>
          <span data-testid="sw-category" className="whitespace-nowrap">{level.category}</span>
        </p>

        {(
          <>
            {/* How far into the level the player is, without a clock */}
            <div className="mt-3 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#031717]/70 ring-1 ring-inset ring-[#2AC3BB]/20">
                <div
                  className="h-full rounded-full bg-[#2AC3BB] transition-[width] duration-300"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                  data-testid="sw-progress-bar"
                />
              </div>
              <span className="shrink-0 font-mono text-[11px] font-black tabular-nums text-[#FBDFC7]" data-testid="sw-progress">
                {found.length} من {level.words.length}
              </span>
            </div>

            {/* The board. Drag across it; a cell belongs to one word only. */}
            <div
              ref={gridRef}
              data-testid="sw-grid"
              onPointerDown={beginDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="relative mx-auto mt-3 grid w-full touch-none select-none grid-cols-7 gap-1 rounded-2xl border border-white/15 bg-white/[0.06] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-8px_24px_rgba(0,0,0,0.35),0_10px_30px_rgba(0,0,0,0.35)]"
              style={{ direction: 'rtl' }}
            >
              {trail && (
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  data-testid="sw-trail"
                  aria-hidden="true"
                >
                  <line
                    x1={trail.x1}
                    y1={trail.y1}
                    x2={trail.x2}
                    y2={trail.y2}
                    stroke="#2AC3BB"
                    strokeOpacity="0.26"
                    strokeWidth="24"
                    strokeLinecap="round"
                  />
                  <line
                    x1={trail.x1}
                    y1={trail.y1}
                    x2={trail.x2}
                    y2={trail.y2}
                    stroke="#EAFDFB"
                    strokeOpacity="0.75"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              {level.grid.map((row, rowIndex) =>
                row.map((letter, colIndex) => {
                  const word = wordAt(rowIndex, colIndex);
                  const color = word ? WORD_COLORS[level.words.findIndex((entry) => entry.word === word) % WORD_COLORS.length] : null;
                  const selected = isSelected(rowIndex, colIndex);
                  return (
                    <div
                      key={`${rowIndex}-${colIndex}`}
                      data-cell={`${rowIndex}-${colIndex}`}
                      data-testid={`sw-cell-${rowIndex}-${colIndex}`}
                      data-found={word ? 'true' : undefined}
                      className={`flex aspect-square items-center justify-center rounded-lg text-[17px] font-black transition-colors duration-150 ${
                        color
                          ? 'text-[#072424]'
                          : selected
                            ? 'bg-[#2AC3BB] text-[#04231f]'
                            : isHinted(rowIndex, colIndex)
                              ? 'bg-[#EE8361]/40 text-[#FCF6EE] ring-1 ring-[#EE8361]'
                              : 'bg-[#0C3232] text-[#FCF6EE] ring-1 ring-inset ring-[#2AC3BB]/20'
                      }`}
                      style={color ? { background: color } : undefined}
                    >
                      {letter}
                    </div>
                  );
                }),
              )}
            </div>

            {phase === 'find' && (
              <>
                {/* The words this level asks for */}
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5" data-testid="sw-words">
                  {level.words.map((entry, index) => {
                    const done = found.includes(entry.word);
                    return (
                      <span
                        key={entry.word}
                        data-testid={`sw-word-${index}`}
                        data-found={done ? 'true' : 'false'}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-black transition-colors ${
                          done
                            ? 'bg-[#2AC3BB]/15 text-[#2AC3BB] line-through decoration-[#2AC3BB]/60'
                            : 'bg-[#031717]/60 text-[#FBDFC7] ring-1 ring-inset ring-white/10'
                        }`}
                      >
                        {entry.word}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={remaining === 0}
                    data-testid="sw-hint"
                    className="flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[#EE8361]/15 px-2.5 py-1.5 text-[11px] font-black text-[#EE8361] ring-1 ring-inset ring-[#EE8361]/40 transition-transform active:scale-[0.98] disabled:bg-transparent disabled:text-[#8BAEAD]/60 disabled:ring-white/10"
                  >
                    <Lightbulb className="h-3.5 w-3.5" strokeWidth={2.6} />
                    <span>تلميح</span>
                    <span className="font-mono text-[10px] opacity-80">−{HINT_COST_POINTS}</span>
                  </button>
                  <p className="text-end text-[11px] font-semibold leading-snug text-[#FBDFC7]/85 [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
                    اسحب بإيدك على الحروف لحد آخر الكلمة
                  </p>
                </div>
              </>
            )}

            {phase === 'secret' && (
              <div className="mt-3" data-testid="sw-secret">
                {/* The riddle, and only now */}
                <div className="rounded-2xl border border-[#EE8361]/45 bg-[#031717]/85 px-3 py-2 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <p className="text-[10px] font-black text-[#EE8361]">الفزورة</p>
                  <p className="mt-0.5 text-[14px] font-black leading-snug text-[#FBDFC7]" data-testid="sw-riddle">
                    {level.clue}
                  </p>
                </div>

                {/* The word being spelled, right to left */}
                <div className="mt-3 flex items-center justify-center gap-1.5" data-testid="sw-slots">
                  {secretSlots.map((poolIndex, slot) => (
                    <button
                      key={slot}
                      type="button"
                      data-slot={slot}
                      data-testid={`sw-slot-${slot}`}
                      onClick={() => takeBack(slot)}
                      aria-label={poolIndex === null ? `خانة ${slot + 1} فاضية` : `شيل الحرف`}
                      className={`flex h-11 w-10 items-center justify-center rounded-xl text-[20px] font-black transition-colors ${
                        poolIndex !== null
                          ? 'bg-[#FBDFC7] text-[#072424] ring-1 ring-white/40'
                          : wrongAttempt
                            ? 'bg-[#EE8361]/25 text-[#EE8361]/70 ring-1 ring-inset ring-[#EE8361]'
                            : 'bg-[#031717]/80 text-[#8BAEAD]/45 ring-1 ring-inset ring-[#2AC3BB]/35'
                      }`}
                    >
                      {poolIndex !== null ? level.pool[poolIndex] : '•'}
                    </button>
                  ))}
                </div>

                {/* The letters the found words are made of, one row per word, so
                    the pool reads as the words it came from and not as a wall. */}
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1.5" data-testid="sw-pool">
                  {level.words.map((entry, wordIndex) => {
                    const offset = level.words
                      .slice(0, wordIndex)
                      .reduce((total, word) => total + word.word.length, 0);
                    return (
                      <React.Fragment key={entry.word}>
                        {wordIndex > 0 && <span aria-hidden="true" className="h-6 w-px bg-white/15" />}
                        <div className="flex items-center gap-1" data-testid={`sw-pool-word-${wordIndex}`}>
                        {entry.word.split('').map((letter, letterIndex) => {
                          const index = offset + letterIndex;
                          const used = usedPool.includes(index);
                          return (
                            <button
                              key={`${letter}-${index}`}
                              type="button"
                              data-pool={index}
                              data-testid={`sw-pool-${index}`}
                              onClick={() => placeLetter(index)}
                              disabled={used || phase !== 'secret'}
                              aria-label={used ? `الحرف ${letter} اتحط في الكلمة` : `الحرف ${letter}`}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-black transition-all ${
                                used
                                  ? 'bg-transparent text-[#8BAEAD]/50 ring-1 ring-inset ring-[#2AC3BB]/15'
                                  : 'bg-[#0C3232] text-[#FCF6EE] ring-1 ring-inset ring-[#2AC3BB]/25 active:scale-95'
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>

                {wrongAttempt && (
                  <p className="mt-2 text-center text-[11px] font-bold text-[#EE8361]" data-testid="sw-wrong">
                    مش الكلمة، جرّب ترتيب تاني
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setSecretSlots(level.secret.split('').map(() => null))}
                  disabled={usedPool.length === 0}
                  data-testid="sw-clear"
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-[12px] font-black text-[#FCF6EE] ring-1 ring-inset ring-white/25 transition-transform active:scale-[0.98] disabled:text-[#9DBDBB] disabled:ring-white/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.6} />
                  <span>امسح</span>
                </button>
              </div>
            )}
          </>
        )}

        <div className="mt-2 flex items-center justify-between border-t border-[#2AC3BB]/25 pt-2 text-[11px] font-bold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
          <span data-testid="sw-allowance">
            {allowance
              ? `محاولات النهارده: ${allowance.remainingPlays} من ${allowance.maxDailyPlays}`
              : 'محاولات النهارده: —'}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="font-mono tabular-nums" data-testid="sw-score">
              {runScore}
            </span>
            <span>نقطة</span>
            {cleared > 0 && <span className="text-[#2AC3BB]">خلصت {cleared} مستوى</span>}
          </span>
        </div>
      </div>

      {phase === 'done' && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-y-auto bg-[#031717]/95 px-6 py-5 text-center backdrop-blur-sm"
          data-testid="sw-done"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#007472] text-[#FBDFC7] ring-1 ring-[#2AC3BB]/50">
            {solved ? <Trophy className="h-7 w-7" strokeWidth={2.2} /> : <X className="h-7 w-7" strokeWidth={2.2} />}
          </div>
          <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-bold text-[#8BAEAD]">
            <span>المستوى {level.level}</span>
            <span>{level.category}</span>
          </div>
          <div className="mt-1 text-[34px] font-black leading-tight text-[#FBDFC7]" data-testid="sw-answer">
            {level.secret}
          </div>
          <div className="mt-1 max-w-[260px] text-[11px] font-semibold leading-snug text-[#8BAEAD]">
            {level.clue}
          </div>
          <div className="mt-1 font-mono text-[15px] font-black text-[#FCF6EE]">{levelScore} نقطة</div>
          <div className="mt-1 flex items-center justify-center gap-2 text-[12px] font-semibold text-[#8BAEAD]">
            <span>{found.length} كلمة × {WORD_POINTS}</span>
            <span>مجموع الرحلة {runScore} نقطة</span>
          </div>

          <div className="mt-3 flex items-center justify-center gap-1" data-testid="sw-stars">
            {[0, 1, 2].map((index) => (
              <Star
                key={index}
                className={`h-6 w-6 ${index < levelStars ? 'text-[#FBDFC7]' : 'text-[#FBDFC7]/20'}`}
                fill={index < levelStars ? '#FBDFC7' : 'transparent'}
                strokeWidth={2}
              />
            ))}
          </div>
          <div className="mt-1 text-[11px] font-bold text-[#8BAEAD]">
            {levelStars > 0 ? `+${levelStars} نجمة` : 'من غير نجوم المرة دي'}
          </div>

          {paid?.ok && (
            <div className="mt-4 flex w-full max-w-[280px] gap-2" data-testid="sw-paid">
              <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
                <div className="text-[10px] font-bold text-[#8BAEAD]">عملات</div>
                <div className="font-mono text-[17px] font-black text-[#EE8361]" dir="ltr">
                  +{paid.coinsAwarded}
                </div>
              </div>
              <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
                <div className="text-[10px] font-bold text-[#8BAEAD]">خبرة</div>
                <div className="font-mono text-[17px] font-black text-[#2AC3BB]" dir="ltr">
                  +{paid.xpAwarded}
                </div>
              </div>
            </div>
          )}

          {claimPending && (
            <p className="mt-3 max-w-[280px] text-center text-[11px] font-bold leading-snug text-[#8BAEAD]" data-testid="sw-claim-pending">
              جارٍ تأكيد المكافأة من السيرفر…
            </p>
          )}

          {refusalNote && (
            <p className="mt-3 max-w-[280px] text-center text-[11px] font-bold leading-snug text-[#EE8361]" data-testid="sw-refusal">
              {refusalNote}
            </p>
          )}

          {starBank !== null && (
            <div className="mt-3 w-full max-w-[280px] rounded-xl bg-[#0C3232] p-2 ring-1 ring-inset ring-[#2AC3BB]/25">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#8BAEAD]">
                <span>نجومك: {starBank}</span>
                <span>النجمة = {STAR_COIN_RATE} عملة</span>
              </div>
              <button
                type="button"
                onClick={handleExchange}
                disabled={starBank < 1 || exchanging}
                data-testid="sw-exchange"
                className="mt-1.5 w-full rounded-lg bg-[#007472] py-2 text-[12px] font-black text-[#FCF6EE] disabled:bg-[#0C3232] disabled:text-[#8BAEAD]"
              >
                {starBank < 1 ? 'مفيش نجوم تحوّلها' : `حوّل ${starBank} نجمة لـ${starsToCoins(starBank)} عملة`}
              </button>
              {exchangeNote && <div className="mt-1 text-center text-[10px] font-bold text-[#2AC3BB]">{exchangeNote}</div>}
            </div>
          )}

          <button
            type="button"
            onClick={() => startLevel(levelNumber + 1)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#2AC3BB] px-4 py-2.5 text-[13px] font-black text-[#031717] transition-transform active:scale-95"
            data-testid="sw-next"
          >
            <Check className="h-4 w-4" strokeWidth={3} />
            المستوى اللي بعده
          </button>
        </div>
      )}
    </div>
  );
};

export default SecretWordGame;
