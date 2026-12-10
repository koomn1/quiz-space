import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { Check, ChevronLeft, Clock, KeyRound, Lightbulb, Star, Trophy, X, Zap } from 'lucide-react';
import { claimGamePlay, fetchGameAllowance, playRefusalNote, type GameAllowance } from '../../lib/miniGamesServer';
import { SECRET_WORD_THEMES, themeById, type LevelPalette } from '../../data/gameLevels';
import {
  buildSecretWordLevel,
  HINT_COST_POINTS,
  LEVEL_SECONDS,
  scoreSecretWordLevel,
  wordBetween,
  wordCells,
  wordPoints,
} from '../../lib/secretWordEngine';
import { playNotificationSound } from '../../lib/sound';
import { STAR_COIN_RATE, starsToCoins } from '../../lib/secretWordStars';
import { SPEED_MULTIPLIER, speedScore, speedStars, speedSummary, speedTier as speedTierFor, type SpeedTier } from '../../lib/speedScore';

export interface SecretWordGameProps {
  onClose?: () => void;
  onComplete?: (rewards: { coins: number; xp: number }) => void;
  userId?: string;
  initialDate?: string;
  /** Which level of the day to open. */
  levelIndex?: number;
  className?: string;
}

type Cell = [number, number];
type Phase = 'play' | 'done';

// One hue per word, near the site palette and with no purple in the set.
// Ordered so consecutive words land on opposite sides of the wheel: two words
// found one after the other never share a family of colour.
const WORD_HUES = [174, 26, 194, 45, 142, 208, 88, 6, 158, 332, 118, 62];

const wordHue = (index: number) => WORD_HUES[index % WORD_HUES.length];

// The marker strokes use their own palette, chosen to sit far from the board and
// the site's teal and dark green: warm reds, oranges, ambers and yellows, plus a
// clean azure. No teal, no green, no purple. Ordered so two words found one after
// the other never land on the same colour.
const MARKER_HUES = [8, 40, 350, 22, 52, 336, 215, 30, 0, 46, 320, 12];

const markerHue = (index: number) => MARKER_HUES[index % MARKER_HUES.length];

/**
 * Translucent wash for one word: faint at its first letter, strongest at its
 * last, so the grid shows which word was found and which way it runs.
 */
export const wordWash = (index: number, t: number, peak = 0.34) =>
  `hsla(${wordHue(index)}, 72%, 58%, ${(0.12 + (peak - 0.12) * t).toFixed(3)})`;

/**
 * The backdrop behind a level, one look per topic, so a level opens like a
 * game screen instead of the same dark panel every time.
 */
/** The backdrop comes from the level table, so a new topic carries its own palette. */
const backdropFor = (categoryId: string): LevelPalette =>
  themeById(SECRET_WORD_THEMES, categoryId)?.palette ?? DEFAULT_PALETTE;

const DEFAULT_PALETTE: LevelPalette = {
  top: 'rgba(42,195,187,0.34)',
  bottom: 'rgba(0,116,114,0.26)',
  dots: 'rgba(42,195,187,0.45)',
  blobs: ['#2AC3BB', '#007472', '#FBDFC7'],
};


const cellKey = (r: number, c: number) => `${r}-${c}`;

/**
 * The stars calls load on demand: the game does not need the database client to
 * draw a level, and a build without the stars functions still plays.
 */
async function awardStars(level: number, stars: number) {
  try {
    const { awardSecretWordStars } = await import('../../lib/db');
    return await awardSecretWordStars(level, stars);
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

interface MarkerSegment {
  /** Centre of the cell this segment sits on, in grid coordinates. */
  cx: number;
  cy: number;
  /** Length of the segment along the word, already inset at both ends. */
  len: number;
}

interface Marker {
  word: string;
  thickness: number;
  angle: number;
  hue: number;
  segments: MarkerSegment[];
}

/**
 * «كلمة السر» — a word-search grid. Find the listed words; the letters no word
 * uses spell the secret word. Every level has its own topic, its own backdrop
 * and one more word than the level before it.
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
  const level = useMemo(
    () => buildSecretWordLevel(initialDate ?? new Date().toISOString().slice(0, 10), levelNumber),
    [initialDate, levelNumber],
  );

  const [found, setFound] = useState<string[]>([]);
  const [startCell, setStartCell] = useState<Cell | null>(null);
  /** Cells the finger is over during a drag, for the trail. */
  const [dragPath, setDragPath] = useState<Cell[]>([]);
  const dragRef = useRef<{ active: boolean; path: Cell[] }>({ active: false, path: [] });
  const suppressClick = useRef(false);
  const [timeLeft, setTimeLeft] = useState(LEVEL_SECONDS);
  const [phase, setPhase] = useState<Phase>('play');
  const [score, setScore] = useState(0);
  const [runScore, setRunScore] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [wrongAttempt, setWrongAttempt] = useState(false);
  // What the run paid, as the database paid it. Nothing is added on this side.
  const [rewards, setRewards] = useState<{ coins: number; xp: number } | null>(null);
  const [rewardNote, setRewardNote] = useState<string | null>(null);
  const [allowance, setAllowance] = useState<GameAllowance | null>(null);

  // Plays left today come from the database, which is also the thing that
  // refuses the fourth one.
  useEffect(() => {
    let alive = true;
    fetchGameAllowance('secret_word').then((serverAllowance) => {
      if (alive) setAllowance(serverAllowance);
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [levelStars, setLevelStars] = useState(0);
  const wordsRef = useRef<HTMLDivElement | null>(null);

  // Per-word motion: the word chips arrive in sequence, and a word pops the
  // moment it is found. Short and flat, no bounce.
  useEffect(() => {
    const host = wordsRef.current;
    if (!host) return;
    const chips = host.querySelectorAll('[data-sw-chip]');
    if (!chips.length) return;
    const tw = gsap.from(chips, {
      y: 7,
      opacity: 0,
      duration: 0.3,
      stagger: 0.035,
      ease: 'power2.out',
      clearProps: 'transform,opacity',
    });
    return () => {
      tw.kill();
    };
  }, [level]);

  useEffect(() => {
    if (!found.length) return;
    const last = found[found.length - 1];
    const chip = wordsRef.current?.querySelector(`[data-sw-word="${last}"]`);
    if (chip) gsap.fromTo(chip, { scale: 0.92 }, { scale: 1, duration: 0.26, ease: 'power2.out' });
  }, [found.length]);
  const [speedTier, setSpeedTier] = useState<SpeedTier>('slow');
  const [starBank, setStarBank] = useState<number | null>(null);
  const [exchangeNote, setExchangeNote] = useState<string | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [gridBox, setGridBox] = useState({ w: 0, h: 0 });

  const gridRef = useRef<HTMLDivElement | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const totalWords = level.words.length;
  const allFound = found.length === totalWords;
  const backdrop = backdropFor(level.categoryId);
  const art = themeById(SECRET_WORD_THEMES, level.categoryId)?.background ?? null;

  useEffect(() => {
    return () => {
      timers.current.forEach(clearTimeout);
    };
  }, []);

  // The board breathes: the topic's colour drifts, and a level opens with its
  // letters arriving instead of appearing. Off when the reader asks for less motion.
  useEffect(() => {
    const root = cardRef.current;
    if (!root) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const blobs = Array.from(root.querySelectorAll<HTMLElement>('.sw-blob'));
    const drift = blobs.map((blob, i) =>
      gsap.to(blob, {
        x: i % 2 === 0 ? 24 : -20,
        y: i % 2 === 0 ? -16 : 22,
        scale: 1.14,
        duration: 8 + i * 2.5,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        delay: i * 0.5,
      }),
    );
    const cells = Array.from(root.querySelectorAll<HTMLElement>('[data-cell]'));
    const entry = cells.length
      ? gsap.from(cells, {
          opacity: 0,
          scale: 0.88,
          y: 10,
          duration: 0.4,
          stagger: { each: 0.012, from: 'center' },
          ease: 'power2.out',
          clearProps: 'opacity,transform',
        })
      : null;
    return () => {
      drift.forEach((tween) => tween.kill());
      entry?.kill();
    };
  }, [level.level]);

  // Level clock
  useEffect(() => {
    if (phase !== 'play') return;
    const id = setInterval(() => setTimeLeft((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  /**
   * The highlighter: one marker stroke per found word, measured off the live
   * cells so it follows the word across the board and survives a resize.
   */
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    const measure = () => {
      const box = grid.getBoundingClientRect();
      setGridBox({ w: box.width, h: box.height });
      const next: Marker[] = [];
      // A cell carries one stroke only: a letter two words share keeps the
      // first stroke and the second passes through the gap around it.
      const claimed = new Set<string>();
      found.forEach((word) => {
        const cells = wordCells(level, word);
        if (cells.length < 2) return;
        const points = cells.map(([r, c]) => {
          const el = grid.querySelector<HTMLElement>(`[data-cell="${cellKey(r, c)}"]`);
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          return {
            key: cellKey(r, c),
            cx: rect.left - box.left + rect.width / 2,
            cy: rect.top - box.top + rect.height / 2,
            w: rect.width,
            h: rect.height,
          };
        });
        if (points.some((point) => point === null)) return;
        const line = points as { key: string; cx: number; cy: number; w: number; h: number }[];
        const firstPoint = line[0];
        const lastPoint = line[line.length - 1];
        const angle = (Math.atan2(lastPoint.cy - firstPoint.cy, lastPoint.cx - firstPoint.cx) * 180) / Math.PI;
        const thickness = firstPoint.h * 0.62;
        // The gap at each joint: wide enough to see two strokes pass each other.
        const gap = Math.max(2.5, firstPoint.w * 0.1);
        const segments: MarkerSegment[] = [];
        line.forEach((point, i) => {
          if (claimed.has(point.key)) return;
          const prev = line[i - 1] ?? point;
          const nextPoint = line[i + 1] ?? point;
          const pitch = i === 0
            ? Math.hypot(nextPoint.cx - point.cx, nextPoint.cy - point.cy)
            : Math.hypot(point.cx - prev.cx, point.cy - prev.cy);
          const len = Math.max(point.w * 0.34, pitch - gap);
          segments.push({ cx: point.cx, cy: point.cy, len });
          claimed.add(point.key);
        });
        if (!segments.length) return;
        next.push({ word, thickness, angle, hue: markerHue(level.words.indexOf(word)), segments });
      });
      setMarkers(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [found, level]);

  const gatherLeftovers = useCallback(() => {
    level.leftover.forEach(([r, c], i) => {
      const cellEl = document.querySelector(`[data-cell="${cellKey(r, c)}"]`);
      const slotEl = document.querySelector(`[data-slot="${i}"]`);
      if (!cellEl || !slotEl) return;
      const from = cellEl.getBoundingClientRect();
      const to = slotEl.getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.textContent = level.grid[r][c];
      ghost.style.cssText = `position:fixed;left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:#FBDFC7;color:#072424;font-weight:900;font-size:18px;z-index:60;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.35)`;
      document.body.appendChild(ghost);
      gsap.to(ghost, {
        x: to.left - from.left,
        y: to.top - from.top,
        duration: 0.62,
        delay: i * 0.07,
        ease: 'power2.inOut',
        onComplete: () => ghost.remove(),
      });
    });
  }, [level]);

  const finish = useCallback(
    (wordsFound: number, secondsLeft: number, hints: number) => {
      const tier = speedTierFor(LEVEL_SECONDS - secondsLeft, LEVEL_SECONDS);
      const baseTotal = scoreSecretWordLevel({
        wordsFound,
        secondsLeft,
        hintsUsed: hints,
        solvedSecret: true,
      });
      const total = speedScore(baseTotal, tier);
      setSpeedTier(tier);
      setScore(total);
      setRunScore((prev) => prev + total);
      setRevealed(level.secret.length);
      setPhase('done');
      gatherLeftovers();

      setRewards(null);
      setRewardNote(null);

      const earnedStars = speedStars(tier, hints);
      setLevelStars(earnedStars);
      // The stars function is not on the database until its migration runs, so a
      // null answer means the exchange stays hidden rather than failing on tap.
      awardStars(level.level, earnedStars)
        .then((bank) => setStarBank(bank ? bank.totalStars : null))
        .catch(() => setStarBank(null));
      // A run of levels is one play: only the first level of the run spends one
      // of the day's attempts. The database records the score, pays the coins
      // and the XP, and says what is left for today.
      if (runScore === 0) {
        void claimGamePlay('secret_word', total).then((outcome) => {
          if (outcome.allowance) setAllowance(outcome.allowance);
          if (outcome.ok) {
            setRewards({ coins: outcome.coinsAwarded, xp: outcome.xpAwarded });
            setRewardNote(null);
          } else {
            setRewards({ coins: 0, xp: 0 });
            setRewardNote(playRefusalNote(outcome.reason));
          }
        });
      }

      try {
        playNotificationSound('success');
        timers.current.push(
          setTimeout(() => {
            confetti({
              particleCount: 100,
              spread: 80,
              origin: { y: 0.6 },
              colors: ['#007472', '#2AC3BB', '#EE8361', '#FCF6EE', '#FBDFC7'],
            });
          }, 700),
        );
      } catch {}
    },
    [gatherLeftovers, level.level, level.secret.length, level.words.length, runScore, userId],
  );

  const startLevel = (next: number) => {
    setLevelNumber(next);
    setFound([]);
    setMarkers([]);
    setStartCell(null);
    setRevealed(0);
    setTimeLeft(LEVEL_SECONDS);
    setHintsUsed(0);
    setScore(0);
    setWrongAttempt(false);
    setRewards(null);
    setLevelStars(0);
    setExchangeNote(null);
    setPhase('play');
  };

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

  /** Ticking a word off: score, reveal, the pop on each letter, and the finish. */
  const commitWord = useCallback((word: string) => {
    const nextFound = [...found, word];
    const cells = wordCells(level, word);

    setFound(nextFound);
    setStartCell(null);
    setScore((prev) => prev + wordPoints(word));
    setRevealed(Math.min(level.secret.length, nextFound.length));
    try {
      playNotificationSound('chime');
    } catch {}

    cells.forEach(([cr, cc], i) => {
      const el = document.querySelector(`[data-cell="${cellKey(cr, cc)}"]`);
      if (!el) return;
      gsap.fromTo(el, { scale: 0.82 }, { scale: 1, duration: 0.34, delay: i * 0.05, ease: 'back.out(2.4)' });
    });

    if (nextFound.length === totalWords) {
      finish(nextFound.length, timeLeft, hintsUsed);
    }
  }, [found, level, totalWords, timeLeft, hintsUsed]);

  const rejectAttempt = () => {
    setStartCell(null);
    setWrongAttempt(true);
    try {
      playNotificationSound('delete');
    } catch {}
    if (gridRef.current) {
      gsap.fromTo(
        gridRef.current,
        { x: 0 },
        { x: 6, duration: 0.06, repeat: 4, yoyo: true, clearProps: 'x', ease: 'power1.inOut' },
      );
    }
    timers.current.push(setTimeout(() => setWrongAttempt(false), 420));
  };

  /**
   * Two ways to play: drag across the letters, the way a highlighter runs, or
   * tap the first letter and then the last. The drag keeps to one straight
   * line, the same eight directions the tap accepts.
   */
  const handleCell = (r: number, c: number) => {
    if (phase !== 'play') return;
    // A drag already handled this gesture; the click that follows is not a tap.
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }

    if (!startCell) {
      setStartCell([r, c]);
      try {
        playNotificationSound('tap');
      } catch {}
      return;
    }

    const word = wordBetween(level, startCell, [r, c]);
    if (word && found.includes(word)) {
      // Already ticked off: tapping its ends again is not a mistake.
      setStartCell(null);
      return;
    }
    if (word) {
      commitWord(word);
      return;
    }

    rejectAttempt();
  };

  const cellFromPoint = (x: number, y: number): Cell | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const cell = el?.closest('[data-cell]') as HTMLElement | null;
    const key = cell?.getAttribute('data-cell');
    if (!key) return null;
    const [r, c] = key.split('-').map(Number);
    return [r, c];
  };

  /** Extending the swipe: one straight line, the same eight directions a tap allows. */
  const extendDrag = (x: number, y: number) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    const cell = cellFromPoint(x, y);
    if (!cell) return;
    const last = drag.path[drag.path.length - 1];
    if (cell[0] === last[0] && cell[1] === last[1]) return;
    if (drag.path.length >= 2) {
      const first = drag.path[0];
      const dir = [drag.path[1][0] - first[0], drag.path[1][1] - first[1]];
      const expected: Cell = [first[0] + dir[0] * drag.path.length, first[1] + dir[1] * drag.path.length];
      if (cell[0] !== expected[0] || cell[1] !== expected[1]) return;
    } else if (Math.abs(cell[0] - last[0]) > 1 || Math.abs(cell[1] - last[1]) > 1) {
      return;
    }
    drag.path.push(cell);
    if (drag.path.length === 2) setStartCell(drag.path[0]);
    setDragPath([...drag.path]);
    try {
      playNotificationSound('tap');
    } catch {}
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>, r: number, c: number) => {
    if (phase !== 'play') return;
    dragRef.current = { active: true, path: [[r, c]] };
    // A fresh gesture: a leftover click suppression from the last drag is stale.
    suppressClick.current = false;
    // Listen on the window, not the grid: capturing the pointer on the grid
    // swallows the click a plain tap needs, and the finger leaves the cell at once.
    const onMove = (ev: PointerEvent) => extendDrag(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      handlePointerUp();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    drag.active = false;
    const path = drag.path;
    dragRef.current = { active: false, path: [] };
    setDragPath([]);
    if (path.length < 2) return; // a plain tap: onClick runs handleCell
    suppressClick.current = true;
    const word = wordBetween(level, path[0], path[path.length - 1]);
    if (word && !found.includes(word)) commitWord(word);
    else if (word) setStartCell(null);
    else rejectAttempt();
  };

  const handleHint = () => {
    if (phase !== 'play' || revealed >= level.secret.length) return;
    setRevealed((prev) => Math.min(level.secret.length, prev + 1));
    setHintsUsed((prev) => prev + 1);
    setScore((prev) => Math.max(0, prev - HINT_COST_POINTS));
    try {
      playNotificationSound('tap');
    } catch {}
  };

  const finishAndClose = () => {
    if (rewards) onComplete?.(rewards);
    onClose?.();
  };

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeLow = timeLeft <= 15;
  const liveTier = speedTierFor(LEVEL_SECONDS - timeLeft, LEVEL_SECONDS);

  return (
    <div
      ref={cardRef}
      dir="rtl"
      data-testid="secret-word-game"
      data-level={level.level}
      className={`relative mx-auto w-full max-w-md overflow-hidden rounded-[28px] font-['Cairo',sans-serif] text-[#FCF6EE] shadow-[0_24px_70px_rgba(0,0,0,0.55)] ring-1 ring-[#2AC3BB]/25 ${className}`}
      style={{ background: `linear-gradient(165deg, ${backdrop.blobs[0]} 0%, #0a2a28 46%, #061d1d 100%)` }}
    >
      {/* Level backdrop: the topic's own light, drifting colour and a dot field */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(120% 75% at 85% -10%, ${backdrop.blobs[0]}bb, rgba(6,29,29,0) 60%), radial-gradient(110% 70% at 8% 108%, ${backdrop.blobs[1]}aa, rgba(6,29,29,0) 62%)`,
        }}
      />
      {art ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <img
            src={art}
            alt=""
            className="h-full w-full object-cover"
            style={{ opacity: 0.9 }}
            decoding="async"
          />
          {/* scrims keep the header, the chips and the footer legible over the art */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(to bottom, rgba(6,29,29,1) 0%, rgba(6,29,29,0.98) 14%, rgba(6,29,29,0.72) 24%, rgba(6,29,29,0.18) 34%, rgba(6,29,29,0) 42%), linear-gradient(to top, rgba(6,29,29,1) 0%, rgba(6,29,29,0.98) 18%, rgba(6,29,29,0.7) 30%, rgba(6,29,29,0.16) 40%, rgba(6,29,29,0) 48%)',
            }}
          />
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="sw-blobs" aria-hidden="true">
        <span className="sw-blob sw-blob-a" style={{ top: '-18%', right: '-20%', width: 360, height: 360, opacity: 0.75, background: `radial-gradient(circle, ${backdrop.blobs[0]}, transparent 62%)` }} />
        <span className="sw-blob sw-blob-b" style={{ bottom: '-24%', left: '-18%', width: 330, height: 330, opacity: 0.55, background: `radial-gradient(circle, ${backdrop.blobs[1]}, transparent 64%)` }} />
        <span className="sw-blob" style={{ top: '34%', left: '52%', width: 260, height: 260, background: `radial-gradient(circle, ${backdrop.blobs[2]}, transparent 70%)` }} />
        <span className="sw-blob" style={{ top: '2%', left: '16%', width: 170, height: 170, opacity: 0.3, background: `radial-gradient(circle, ${backdrop.blobs[2]}, transparent 72%)` }} />
      </div>
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage: `radial-gradient(${backdrop.dots} 1px, transparent 1px)`,
          backgroundSize: '18px 18px',
          maskImage: 'radial-gradient(120% 80% at 50% 0%, #000 30%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(120% 80% at 50% 0%, #000 30%, transparent 75%)',
        }}
      />

      <div className="relative px-4 pt-4 pb-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#007472] text-[#FBDFC7] ring-1 ring-[#2AC3BB]/40">
              <KeyRound className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div>
              <h2 className="text-[17px] font-black leading-tight">كلمة السر</h2>
              <p className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
                <span
                  data-testid="sw-level"
                  className="rounded-md bg-[#2AC3BB]/15 px-1.5 py-0.5 font-black text-[#2AC3BB]"
                >
                  المستوى {level.level}
                </span>
                <span>{level.category}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className={`flex items-center gap-1 rounded-xl px-2 py-1.5 font-mono text-[13px] font-bold tabular-nums ring-1 ${
                timeLow
                  ? 'bg-[#EE8361] text-[#072424] ring-[#EE8361]'
                  : 'bg-[#FCF6EE] text-[#072424] ring-[#FCF6EE]'
              }`}
              data-testid="sw-timer"
            >
              <Clock className="h-3.5 w-3.5" strokeWidth={2.6} />
              <span>
                {minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}
              </span>
            </div>
            <div
              data-testid="sw-speed-live"
              title="سرعة الحل: خلّص بدري وخد أكتر"
              className={`flex items-center gap-1 rounded-xl px-2 py-1.5 text-[12px] font-black ring-1 tabular-nums ${
                liveTier === 'fast'
                  ? 'bg-[#2AC3BB] text-[#04231f] ring-[#2AC3BB]'
                  : liveTier === 'middle'
                    ? 'bg-[#FBDFC7] text-[#072424] ring-[#FBDFC7]'
                    : 'bg-[#EE8361]/20 text-[#EE8361] ring-[#EE8361]/40'
              }`}
            >
              <Zap className="h-3.5 w-3.5" strokeWidth={2.6} />×{SPEED_MULTIPLIER[liveTier]}
            </div>
            <div className="whitespace-nowrap rounded-xl bg-[#0C3232] px-2 py-1.5 text-[12px] font-black text-[#FBDFC7] ring-1 ring-inset ring-[#2AC3BB]/25">
              <span className="font-mono" data-testid="sw-score">
                {score}
              </span>{' '}
              نقطة
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق اللعبة"
                className="rounded-xl p-1.5 text-[#8BAEAD] hover:bg-white/10 hover:text-[#FCF6EE]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* The secret word, revealed one letter per word found */}
        <div className="mt-3 flex items-center justify-center gap-1" data-testid="sw-secret">
          {level.secret.split('').map((letter, i) => {
            const shown = i < revealed;
            return (
              <span
                key={i}
                data-slot={i}
                className={`flex h-9 w-8 items-center justify-center rounded-lg text-[18px] font-black ${
                  shown
                    ? 'bg-[#FBDFC7] text-[#072424]'
                    : 'bg-[#031717] text-transparent ring-1 ring-inset ring-[#2AC3BB]/30'
                }`}
              >
                {shown ? letter : '•'}
              </span>
            );
          })}
        </div>
        <p className="mt-1.5 text-center text-[11px] font-semibold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
          ابحث عن الكلمات المتبقية لتكتشف كلمة السر
        </p>

        {/* Grid */}
        <div
          ref={gridRef}
          data-testid="sw-grid"
          className="relative mt-3 grid touch-none select-none gap-1.5 rounded-2xl border border-white/15 bg-white/[0.07] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-8px_24px_rgba(0,0,0,0.35),0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-[2px]"
          style={{ gridTemplateColumns: `repeat(${level.size}, minmax(0, 1fr))` }}
        >
          {level.grid.map((row, r) =>
            row.map((letter, c) => {
              const isStart = startCell?.[0] === r && startCell?.[1] === c;
              const inDrag = dragPath.some(([dr, dc]) => dr === r && dc === c);
              return (
                <button
                  key={cellKey(r, c)}
                  type="button"
                  data-cell={cellKey(r, c)}
                  data-testid={`sw-cell-${r}-${c}`}
                  onClick={() => handleCell(r, c)}
                  onPointerDown={(event) => handlePointerDown(event, r, c)}
                  className={`relative z-10 flex h-9 items-center justify-center rounded-lg text-[17px] font-black transition-colors ${
                    isStart
                      ? 'bg-[#007472] text-[#FCF6EE] ring-2 ring-[#EE8361]'
                      : inDrag
                        ? 'bg-[#007472] text-[#FCF6EE] ring-2 ring-[#2AC3BB]'
                        : 'bg-[#0C3232] text-[#FCF6EE]'
                  }`}
                >
                  {letter}
                </button>
              );
            }),
          )}

          {/* The highlighter, drawn over the letters the way a marker would be */}
          <svg
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
            viewBox={`0 0 ${Math.max(1, gridBox.w)} ${Math.max(1, gridBox.h)}`}
            style={{ mixBlendMode: 'normal' }}
            aria-hidden="true"
            data-testid="sw-marks"
          >
            {markers.map((marker) => {
              const lastSegment = marker.segments.length - 1;
              return marker.segments.map((segment, i) => (
                <rect
                  key={`${marker.word}-${i}`}
                  data-mark={marker.word}
                  data-mark-cell={i}
                  x={0}
                  y={0}
                  width={segment.len}
                  height={marker.thickness}
                  rx={i === 0 || i === lastSegment ? marker.thickness / 2 : 1.5}
                  fill={`hsl(${marker.hue}, 92%, 62%)`}
                  fillOpacity={0.62}
                  transform={`translate(${segment.cx} ${segment.cy}) rotate(${marker.angle}) translate(${-segment.len / 2} ${-marker.thickness / 2})`}
                />
              ));
            })}
          </svg>
        </div>

        {/* Word list */}
        <div ref={wordsRef} className="mt-3 flex flex-wrap justify-center gap-1.5" data-testid="sw-words">
          {level.words.map((word, wi) => {
            const isFound = found.includes(word);
            return (
              <span
                key={word}
                data-sw-chip
                data-sw-word={word}
                style={isFound ? { backgroundColor: wordWash(wi, 1, 0.45) } : undefined}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-bold ${
                  isFound
                    ? 'text-[#FCF6EE] line-through decoration-2'
                    : 'bg-[#0C3232]/95 text-[#FCF6EE] ring-1 ring-inset ring-[#2AC3BB]/35'
                }`}
              >
                {isFound && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                {word}
              </span>
            );
          })}
        </div>

        {/* Controls */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleHint}
            disabled={phase !== 'play' || revealed >= level.secret.length}
            data-testid="sw-hint"
            className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#EE8361] px-3 py-2.5 text-[13px] font-black text-[#072424] transition-transform active:scale-[0.98] disabled:bg-[#0C3232] disabled:text-[#8BAEAD]"
          >
            <Lightbulb className="h-4 w-4" strokeWidth={2.6} />
            {revealed >= level.secret.length ? (
              <span>كلمة السر ظهرت</span>
            ) : (
              <>
                <span>اكشف حرف</span>
                <span className="font-mono text-[11px] opacity-70">−{HINT_COST_POINTS}</span>
              </>
            )}
          </button>

          <span className="text-[11px] font-bold text-[#8BAEAD]">
            {found.length} من {totalWords}
          </span>
        </div>

        {wrongAttempt && (
          <p className="mt-2 text-center text-[11px] font-bold text-[#EE8361]" data-testid="sw-wrong">
            مش كلمة من القائمة
          </p>
        )}

        <div className="mt-2 flex items-center justify-between border-t border-[#2AC3BB]/25 pt-2 text-[11px] font-bold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
          <span>
            محاولات النهارده: {allowance ? `${allowance.remainingPlays} من ${allowance.maxDailyPlays}` : 'جارٍ التحقق…'}
          </span>
          <span>{allFound ? 'كلمة السر ظهرت' : 'دوس على أول حرف وآخر حرف للكلمة'}</span>
        </div>
      </div>

      {phase === 'done' && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#031717]/95 px-6 text-center backdrop-blur-sm"
          data-testid="sw-done"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#007472] text-[#FBDFC7] ring-1 ring-[#2AC3BB]/50">
            <Trophy className="h-7 w-7" strokeWidth={2.2} />
          </div>
          <div className="mt-3 text-[11px] font-bold tracking-widest text-[#8BAEAD]">
            المستوى {level.level} · {level.category}
          </div>
          <div className="mt-1 text-[34px] font-black leading-tight text-[#FBDFC7]">
            {level.secret}
          </div>
          <div className="mt-1 font-mono text-[15px] font-black text-[#FCF6EE]">{score} نقطة</div>
          <div className="mt-1 text-[12px] font-semibold text-[#8BAEAD]">
            {found.length} من {totalWords} · مجموع الرحلة {runScore} نقطة
          </div>
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#2AC3BB]/15 px-3 py-1 text-[11px] font-black text-[#2AC3BB]" data-testid="sw-speed">
            <Clock className="h-3 w-3" strokeWidth={2.6} />
            {speedSummary(speedTier)}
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

          <div className="mt-4 flex w-full max-w-[280px] gap-2">
            <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
              <div className="text-[10px] font-bold text-[#8BAEAD]">عملات</div>
              <div className="font-mono text-[17px] font-black text-[#EE8361]" dir="ltr">
                {rewards ? `+${rewards.coins}` : '…'}
              </div>
            </div>
            <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
              <div className="text-[10px] font-bold text-[#8BAEAD]">خبرة</div>
              <div className="font-mono text-[17px] font-black text-[#2AC3BB]" dir="ltr">
                {rewards ? `+${rewards.xp}` : '…'}
              </div>
            </div>
          </div>

          {rewardNote && (
            <p className="mt-2 w-full max-w-[280px] text-center text-[11px] font-bold text-[#FBDFC7]">{rewardNote}</p>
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
                {starBank < 1
                  ? 'مفيش نجوم تحوّلها'
                  : `حوّل ${starBank} نجمة لـ${starsToCoins(starBank)} عملة`}
              </button>
              {exchangeNote && (
                <div className="mt-1 text-center text-[10px] font-bold text-[#2AC3BB]">{exchangeNote}</div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => startLevel(levelNumber + 1)}
            data-testid="sw-next"
            className="mt-4 flex w-full max-w-[280px] items-center justify-center gap-1 rounded-xl bg-[#2AC3BB] py-3 text-[15px] font-black text-[#072424] active:scale-[0.98]"
          >
            <span>المستوى {level.level + 1}</span>
            <ChevronLeft className="h-4 w-4" strokeWidth={3} />
          </button>

          <button
            type="button"
            onClick={finishAndClose}
            data-testid="sw-done-btn"
            className="mt-2 w-full max-w-[280px] rounded-xl bg-[#EE8361] py-3 text-[15px] font-black text-[#072424] active:scale-[0.98]"
          >
            تم
          </button>
        </div>
      )}
    </div>
  );
};

export default SecretWordGame;
