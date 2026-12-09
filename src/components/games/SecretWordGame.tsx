import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { Clock, KeyRound, Lightbulb, Trophy, X } from 'lucide-react';
import { getDailyGameAllowance, recordGamePlay } from '../../lib/miniGamesEngine';
import {
  buildSecretWordLevel,
  HINT_COST_POINTS,
  LEVEL_SECONDS,
  scoreSecretWordLevel,
  summarizeSecretWordRun,
  wordBetween,
  wordPoints,
} from '../../lib/secretWordEngine';
import { playNotificationSound } from '../../lib/sound';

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

/**
 * Translucent wash for one word: faint at its first letter, strongest at its
 * last, so the grid shows which word was found and which way it runs. Two words
 * that cross layer their washes, and both stay visible.
 */
export const wordWash = (index: number, t: number, peak = 0.34) =>
  `hsla(${wordHue(index)}, 72%, 58%, ${(0.12 + (peak - 0.12) * t).toFixed(3)})`;

const cellKey = (r: number, c: number) => `${r}-${c}`;

/**
 * «كلمة السر» — a word-search grid. Find the listed words; the letters no word
 * uses spell the secret word.
 */
export const SecretWordGame: React.FC<SecretWordGameProps> = ({
  onClose,
  onComplete,
  userId = 'guest-player',
  initialDate,
  levelIndex = 0,
  className = '',
}) => {
  const level = useMemo(
    () => buildSecretWordLevel(initialDate ?? new Date().toISOString().slice(0, 10), levelIndex),
    [initialDate, levelIndex],
  );

  const [found, setFound] = useState<string[]>([]);
  const [foundCells, setFoundCells] = useState<Record<string, Array<{ word: number; t: number }>>>({});
  const [startCell, setStartCell] = useState<Cell | null>(null);
  const [timeLeft, setTimeLeft] = useState(LEVEL_SECONDS);
  const [phase, setPhase] = useState<Phase>('play');
  const [score, setScore] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [wrongAttempt, setWrongAttempt] = useState(false);
  const [rewards, setRewards] = useState<{ coins: number; xp: number } | null>(null);
  const [allowance, setAllowance] = useState(() => getDailyGameAllowance(userId, 'secret_word'));

  const gridRef = useRef<HTMLDivElement | null>(null);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const totalWords = level.words.length;
  const allFound = found.length === totalWords;

  useEffect(() => {
    return () => {
      timers.current.forEach(clearTimeout);
    };
  }, []);

  // Level clock
  useEffect(() => {
    if (phase !== 'play') return;
    const id = setInterval(() => setTimeLeft((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(id);
  }, [phase]);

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
      const total = scoreSecretWordLevel({
        wordsFound,
        secondsLeft,
        hintsUsed: hints,
        solvedSecret: true,
      });
      setScore(total);
      setRevealed(level.secret.length);
      setPhase('done');
      gatherLeftovers();

      const summary = summarizeSecretWordRun(total, 1);
      setRewards({ coins: summary.coins, xp: summary.xp });
      recordGamePlay(userId, 'secret_word', summary.totalScore);
      setAllowance(getDailyGameAllowance(userId, 'secret_word'));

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
    [gatherLeftovers, level.secret.length, userId],
  );

  const handleCell = (r: number, c: number) => {
    if (phase !== 'play') return;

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
      const wordIndex = Math.max(0, level.words.indexOf(word));
      const nextFound = [...found, word];
      const cells = level.placements.find((p) => p.word === word)?.cells ?? [];

      setFound(nextFound);
      setFoundCells((prev) => {
        const next = { ...prev };
        cells.forEach(([cr, cc], i) => {
          const key = cellKey(cr, cc);
          const t = cells.length > 1 ? i / (cells.length - 1) : 1;
          next[key] = [...(next[key] ?? []), { word: wordIndex, t }];
        });
        return next;
      });
      setStartCell(null);
      setScore((prev) => prev + wordPoints(word));
      setRevealed(Math.min(level.secret.length, nextFound.length));
      try {
        playNotificationSound('chime');
      } catch {}

      cells.forEach(([cr, cc], i) => {
        const el = document.querySelector(`[data-cell="${cellKey(cr, cc)}"]`);
        if (!el) return;
        gsap.fromTo(
          el,
          { scale: 0.82 },
          { scale: 1, duration: 0.34, delay: i * 0.05, ease: 'back.out(2.4)' },
        );
      });

      if (nextFound.length === totalWords) {
        finish(nextFound.length, timeLeft, hintsUsed);
      }
      return;
    }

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

  return (
    <div
      dir="rtl"
      data-testid="secret-word-game"
      className={`relative mx-auto w-full max-w-md overflow-hidden rounded-[28px] bg-[#072424] font-['Cairo',sans-serif] text-[#FCF6EE] shadow-[0_24px_70px_rgba(0,0,0,0.55)] ring-1 ring-[#2AC3BB]/25 ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 70% at 88% -10%, rgba(42,195,187,0.16), rgba(7,36,36,0) 60%)',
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
              <p className="text-[11px] font-semibold text-[#8BAEAD]">{level.category}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div
              className={`flex items-center gap-1 rounded-xl px-2 py-1.5 font-mono text-[13px] font-bold tabular-nums ring-1 ${
                timeLow
                  ? 'bg-[#EE8361] text-[#072424] ring-[#EE8361]'
                  : 'bg-[#031717] text-[#FCF6EE] ring-[#2AC3BB]/25'
              }`}
              data-testid="sw-timer"
            >
              <Clock className="h-3.5 w-3.5" strokeWidth={2.6} />
              <span>
                {minutes.toString().padStart(2, '0')}:{seconds.toString().padStart(2, '0')}
              </span>
            </div>
            <div className="rounded-xl bg-[#0C3232] px-2 py-1.5 text-[12px] font-black text-[#FBDFC7] ring-1 ring-inset ring-[#2AC3BB]/25">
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
        <p className="mt-1.5 text-center text-[11px] font-semibold text-[#8BAEAD]">
          ابحث عن الكلمات المتبقية لتكتشف كلمة السر
        </p>

        {/* Grid */}
        <div
          ref={gridRef}
          data-testid="sw-grid"
          className="mt-3 grid grid-cols-7 gap-1.5 rounded-2xl border border-[#2AC3BB]/20 bg-[#031717] p-2 shadow-[inset_0_3px_16px_rgba(0,0,0,0.5)]"
        >
          {level.grid.map((row, r) =>
            row.map((letter, c) => {
              const marks = foundCells[cellKey(r, c)];
              const isStart = startCell?.[0] === r && startCell?.[1] === c;
              return (
                <button
                  key={cellKey(r, c)}
                  type="button"
                  data-cell={cellKey(r, c)}
                  data-testid={`sw-cell-${r}-${c}`}
                  onClick={() => handleCell(r, c)}
                  style={
                    marks
                      ? {
                          backgroundImage: marks
                            .map((mark) => {
                              const wash = wordWash(mark.word, mark.t);
                              return `linear-gradient(${wash}, ${wash})`;
                            })
                            .join(', '),
                        }
                      : undefined
                  }
                  className={`flex h-9 items-center justify-center rounded-lg text-[17px] font-black transition-colors ${
                    isStart
                      ? 'bg-[#007472] text-[#FCF6EE] ring-2 ring-[#EE8361]'
                      : marks
                        ? 'text-[#FCF6EE] shadow-[inset_0_0_0_1px_rgba(252,246,238,0.16)]'
                        : 'bg-[#0C3232] text-[#FCF6EE]'
                  }`}
                >
                  {letter}
                </button>
              );
            }),
          )}
        </div>

        {/* Word list */}
        <div className="mt-3 flex flex-wrap justify-center gap-1.5" data-testid="sw-words">
          {level.words.map((word, wi) => {
            const isFound = found.includes(word);
            return (
              <span
                key={word}
                style={isFound ? { backgroundColor: wordWash(wi, 1, 0.45) } : undefined}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-bold ${
                  isFound
                    ? 'text-[#FCF6EE] line-through decoration-2'
                    : 'bg-[#0C3232] text-[#FCF6EE]/85'
                }`}
              >
                {isFound && <span className="text-[10px]">✓</span>}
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

        <div className="mt-2 flex items-center justify-between border-t border-[#2AC3BB]/15 pt-2 text-[11px] font-bold text-[#8BAEAD]">
          <span>محاولات النهارده: {allowance.remainingPlays} من {allowance.maxDailyPlays}</span>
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
          <div className="mt-3 text-[11px] font-bold tracking-widest text-[#8BAEAD]">كلمة السر</div>
          <div className="mt-1 text-[34px] font-black leading-tight text-[#FBDFC7]">
            {level.secret}
          </div>
          <div className="mt-1 font-mono text-[15px] font-black text-[#FCF6EE]">{score} نقطة</div>
          <div className="mt-1 text-[12px] font-semibold text-[#8BAEAD]">
            {found.length} من {totalWords}
          </div>

          <div className="mt-5 flex w-full max-w-[280px] gap-2">
            <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
              <div className="text-[10px] font-bold text-[#8BAEAD]">عملات</div>
              <div className="font-mono text-[17px] font-black text-[#EE8361]" dir="ltr">
                +{rewards?.coins ?? 0}
              </div>
            </div>
            <div className="flex-1 rounded-xl bg-[#0C3232] py-2.5 ring-1 ring-inset ring-[#2AC3BB]/25">
              <div className="text-[10px] font-bold text-[#8BAEAD]">خبرة</div>
              <div className="font-mono text-[17px] font-black text-[#2AC3BB]" dir="ltr">
                +{rewards?.xp ?? 0}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={finishAndClose}
            data-testid="sw-done-btn"
            className="mt-5 w-full max-w-[280px] rounded-xl bg-[#EE8361] py-3 text-[15px] font-black text-[#072424] active:scale-[0.98]"
          >
            تم
          </button>
        </div>
      )}
    </div>
  );
};

export default SecretWordGame;
