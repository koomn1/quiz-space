import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { Check, ChevronLeft, Clock, KeyRound, Lightbulb, RotateCcw, Star, Trophy, X, Zap } from 'lucide-react';
import { claimGamePlay, fetchGameAllowance, playRefusalNote, type GameAllowance, type PlayOutcome } from '../../lib/miniGamesServer';
import { SECRET_WORD_THEMES, themeById, type LevelPalette } from '../../data/gameLevels';
import {
  buildSecretWordRound,
  HINT_COST_POINTS,
  scoreSecretWordRound,
  wordPoints,
  type SecretWordRound,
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

type Phase = 'play' | 'done';

/** The backdrop behind a round, one look per topic, so a level opens like a game screen. */
const backdropFor = (categoryId: string): LevelPalette =>
  themeById(SECRET_WORD_THEMES, categoryId)?.palette ?? DEFAULT_PALETTE;

/** Room to breathe between the riddle panel and the edge of the screen. */
const PANEL_AIR = 24;

const DEFAULT_PALETTE: LevelPalette = {
  top: 'rgba(42,195,187,0.34)',
  bottom: 'rgba(0,116,114,0.26)',
  dots: 'rgba(42,195,187,0.45)',
  blobs: ['#2AC3BB', '#007472', '#FBDFC7'],
};

/**
 * The stars calls load on demand: the game does not need the database client to
 * draw a round, and a build without the stars functions still plays.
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
 * «كلمة السر» — a box of scrambled letters.
 *
 * The clue says what the word means, the slots show how many letters it has,
 * and the box holds those letters shuffled together with a few that do not
 * belong. Tap the letters in order, or tap a slot to take a letter back. Solve
 * it before the clock runs out and the speed band multiplies the points; the
 * hint gives away one letter in its place for a few points.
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
  const round: SecretWordRound = useMemo(
    () => buildSecretWordRound(initialDate ?? new Date().toISOString().slice(0, 10), levelNumber),
    [initialDate, levelNumber],
  );

  const letters = round.word.split('');
  const [slots, setSlots] = useState<Array<string | null>>(() => letters.map(() => null));
  /** Which box tile fills each slot, so a letter can go back where it came from. */
  const [slotTiles, setSlotTiles] = useState<Array<number | null>>(() => letters.map(() => null));
  /** Slots the hint filled: they stay put until the round ends. */
  const [locked, setLocked] = useState<boolean[]>(() => letters.map(() => false));
  const [timeLeft, setTimeLeft] = useState(round.seconds);
  const [phase, setPhase] = useState<Phase>('play');
  const [solved, setSolved] = useState(false);
  const [roundScore, setRoundScore] = useState(0);
  const [runScore, setRunScore] = useState(0);
  const [cleared, setCleared] = useState(0);
  /**
   * A row was completed. It stays true when a wrong row goes back to the box, so
   * the riddle stays readable until the player starts the next row.
   */
  const [rowCompleted, setRowCompleted] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [wrongAttempt, setWrongAttempt] = useState(false);
  const [speedTier, setSpeedTier] = useState<SpeedTier>('slow');
  const [levelStars, setLevelStars] = useState(0);
  /** What the database paid for the last finished word, or why it paid nothing. */
  const [paid, setPaid] = useState<PlayOutcome | null>(null);
  // True from the moment the run is sent until the server answers. The card shows "confirming"
  // while this is true, so a slow or lost response never reads as "nothing was paid".
  const [claimPending, setClaimPending] = useState(false);
  const [refusalNote, setRefusalNote] = useState<string | null>(null);
  const [starBank, setStarBank] = useState<number | null>(null);
  const [exchangeNote, setExchangeNote] = useState<string | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [allowance, setAllowance] = useState<GameAllowance | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const riddleRef = useRef<HTMLDivElement | null>(null);
  /** The riddle is scrolled to once per appearance, not on every render. */
  const riddleScrolled = useRef(false);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const finishedRef = useRef(false);

  // A new round starts empty, with a fresh clock. The run's score and the
  // number of words cleared carry over.
  useEffect(() => {
    finishedRef.current = false;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setSlots(round.word.split('').map(() => null));
    setSlotTiles(round.word.split('').map(() => null));
    setRowCompleted(false);
    setLocked(round.word.split('').map(() => false));
    setTimeLeft(round.seconds);
    setHintsUsed(0);
    setRoundScore(0);
    setSolved(false);
    setWrongAttempt(false);
    setPaid(null);
    setClaimPending(false);
    setRefusalNote(null);
    setLevelStars(0);
    setStarBank(null);
    setExchangeNote(null);
    setPhase('play');
  }, [round]);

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

  useEffect(() => {
    return () => {
      timers.current.forEach(clearTimeout);
    };
  }, []);

  // The board breathes: the topic's colour drifts, and a round opens with its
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
    const tiles = Array.from(root.querySelectorAll<HTMLElement>('[data-tile]'));
    const entry = tiles.length
      ? gsap.from(tiles, {
          // Motion only: a letter must never be invisible because an entrance
          // was interrupted, so the tiles keep their opacity throughout.
          scale: 0.86,
          y: 8,
          duration: 0.38,
          stagger: { each: 0.03, from: 'start' },
          ease: 'power2.out',
          clearProps: 'transform',
        })
      : null;
    return () => {
      drift.forEach((tween) => tween.kill());
      entry?.kill();
    };
  }, [round.level]);

  // Round clock
  useEffect(() => {
    if (phase !== 'play') return;
    const id = setInterval(() => setTimeLeft((prev) => Math.max(0, prev - 1)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const finishRound = useCallback(
    (didSolve: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;

      const tier: SpeedTier = didSolve ? speedTierFor(round.seconds - timeLeft, round.seconds) : 'timeout';
      const base = scoreSecretWordRound({
        word: round.word,
        solved: didSolve,
        secondsLeft: timeLeft,
        hintsUsed,
        clockSeconds: round.seconds,
      });
      const total = speedScore(base, tier);
      const earnedStars = didSolve ? speedStars(tier, hintsUsed) : 0;

      setSpeedTier(tier);
      setSolved(didSolve);
      setRoundScore(total);
      setLevelStars(earnedStars);
      setPhase('done');
      setStarBank(null);

      if (didSolve) {
        setRunScore((prev) => prev + total);
        setCleared((prev) => prev + 1);
      }

      // One finished word is one play. The score is the only thing this page
      // sends: the database records the play, pays the coins and the XP, and
      // hands back what it left behind. Nothing is added or counted here.
      setPaid(null);
      setRefusalNote(null);
      setClaimPending(true);
      void claimGamePlay('secret_word', total).then((outcome) => {
        setClaimPending(false);
        setPaid(outcome);
        if (outcome.allowance) setAllowance(outcome.allowance);
        if (!outcome.ok) {
          // Nothing was recorded, so nothing was paid: no stars on the screen
          // either, or the page would print a number the database never wrote.
          setRefusalNote(playRefusalNote(outcome.reason));
          setLevelStars(0);
        }
        if (outcome.ok && didSolve) {
          awardStars(round.level, earnedStars)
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
                particleCount: 100,
                spread: 80,
                origin: { y: 0.6 },
                colors: ['#007472', '#2AC3BB', '#EE8361', '#FCF6EE', '#FBDFC7'],
              });
            }, 550),
          );
        } else {
          playNotificationSound('delete');
        }
      } catch {}
    },
    [hintsUsed, round.level, round.seconds, round.word, timeLeft, userId],
  );

  // The clock running out ends the round where it stands.
  useEffect(() => {
    if (phase === 'play' && timeLeft <= 0) finishRound(false);
  }, [timeLeft, phase, finishRound]);

  const shake = useCallback(() => {
    setWrongAttempt(true);
    if (boxRef.current) {
      gsap.fromTo(
        boxRef.current,
        { x: 0 },
        { x: 6, duration: 0.06, repeat: 4, yoyo: true, clearProps: 'x', ease: 'power1.inOut' },
      );
    }
    try {
      playNotificationSound('delete');
    } catch {}
    timers.current.push(setTimeout(() => setWrongAttempt(false), 700));
  }, []);

  const checkAnswer = useCallback(
    (built: string[]) => {
      if (built.join('') === round.word) {
        finishRound(true);
        return;
      }
      shake();
      // The letters go back in the box, the hint's letters stay.
      timers.current.push(
        setTimeout(() => {
          setSlots((prev) => prev.map((letter, i) => (locked[i] ? letter : null)));
          setSlotTiles((prev) => prev.map((tile, i) => (locked[i] ? tile : null)));
        }, 620),
      );
    },
    [finishRound, locked, round.word, shake],
  );

  /** Tapping a letter puts it in the first empty slot; the last letter checks the word. */
  const placeTile = (index: number) => {
    if (phase !== 'play') return;
    if (slotTiles.includes(index)) return;
    const slot = slots.findIndex((letter) => letter === null);
    if (slot < 0) return;

    const nextSlots = [...slots];
    nextSlots[slot] = round.tiles[index];
    const nextTiles = [...slotTiles];
    nextTiles[slot] = index;
    setSlots(nextSlots);
    setSlotTiles(nextTiles);
    setRowCompleted(nextSlots.every((letter) => letter !== null));

    try {
      playNotificationSound('tap');
    } catch {}

    const tileEl = boxRef.current?.querySelector<HTMLElement>(`[data-tile="${index}"]`);
    if (tileEl) gsap.fromTo(tileEl, { scale: 0.92 }, { scale: 1, duration: 0.2, ease: 'power2.out' });

    if (nextSlots.every((letter) => letter !== null)) checkAnswer(nextSlots as string[]);
  };

  /** Tapping a filled slot takes that letter back, and every letter after it. */
  const takeBack = (slot: number) => {
    if (phase !== 'play' || locked[slot] || slots[slot] === null) return;
    setRowCompleted(false);
    setSlots((prev) => prev.map((letter, i) => (i >= slot ? null : letter)));
    setSlotTiles((prev) => prev.map((tile, i) => (i >= slot ? null : tile)));
    try {
      playNotificationSound('tap');
    } catch {}
  };

  const clearSlots = () => {
    if (phase !== 'play') return;
    setRowCompleted(false);
    setSlots((prev) => prev.map((letter, i) => (locked[i] ? letter : null)));
    setSlotTiles((prev) => prev.map((tile, i) => (locked[i] ? tile : null)));
    try {
      playNotificationSound('tap');
    } catch {}
  };

  /** The hint gives away one letter in its place and takes a tile out of the box. */
  const handleHint = () => {
    if (phase !== 'play') return;
    const slot = slots.findIndex((letter, i) => letter === null && !locked[i]);
    if (slot < 0) return;
    const letter = round.word[slot];

    // Prefer a tile the player has not placed yet; otherwise take one back off the board.
    let tile = round.tiles.findIndex((value, i) => value === letter && !slotTiles.includes(i));
    let release = -1;
    if (tile < 0) {
      release = slotTiles.findIndex((value, i) => value !== null && round.tiles[value] === letter && !locked[i]);
      if (release >= 0) tile = slotTiles[release] as number;
    }

    setSlots((prev) => {
      const next = prev.map((value, i) => (i === release ? null : value));
      next[slot] = letter;
      setRowCompleted(next.every((value) => value !== null));
      return next;
    });
    setSlotTiles((prev) => {
      const next = prev.map((value, i) => (i === release ? null : value));
      next[slot] = tile >= 0 ? tile : null;
      return next;
    });
    setLocked((prev) => prev.map((value, i) => (i === slot ? true : value)));
    setHintsUsed((prev) => prev + 1);

    try {
      playNotificationSound('chime');
    } catch {}
    const slotEl = cardRef.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    if (slotEl) gsap.fromTo(slotEl, { scale: 0.8 }, { scale: 1, duration: 0.3, ease: 'back.out(2.2)' });
  };

  /** The next level: the round effect above clears the board and the clock. */
  const startRound = (next: number) => setLevelNumber(next);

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

  const finishAndClose = () => onClose?.();

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeLow = timeLeft <= 12;
  const liveTier = speedTierFor(round.seconds - timeLeft, round.seconds);
  const backdrop = backdropFor(round.categoryId);
  const art = themeById(SECRET_WORD_THEMES, round.categoryId)?.background ?? null;
  const filled = slots.filter((letter) => letter !== null).length;
  /**
   * The riddle is the payoff of the round, so it comes to the player instead of
   * waiting below the fold: when it appears it scrolls itself into view, once,
   * and comes to rest with room under it rather than flush against the edge.
   */
  useEffect(() => {
    if (!rowCompleted || phase !== 'play') {
      riddleScrolled.current = false;
      return;
    }
    if (riddleScrolled.current) return;
    riddleScrolled.current = true;
    const el = riddleRef.current;
    if (!el) return;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const rect = el.getBoundingClientRect();
    if (rect.top >= PANEL_AIR && rect.bottom <= viewportHeight - PANEL_AIR) return;
    const delta = rect.bottom - (viewportHeight - PANEL_AIR);
    const scroller = document.scrollingElement as HTMLElement | null;
    const from = scroller ? scroller.scrollTop : window.scrollY;
    window.scrollTo({ top: Math.max(0, from + delta), behavior: 'smooth' });
  }, [rowCompleted, phase]);

  const canHint = phase === 'play' && slots.some((letter, i) => letter === null && !locked[i]);
  /** A word is a play, so the ladder stops when the day's plays are gone. */
  const canContinue = !allowance || allowance.remainingPlays > 0;

  return (
    <div
      ref={cardRef}
      dir="rtl"
      data-testid="secret-word-game"
      data-level={round.level}
      className={`relative mx-auto w-full max-w-md overflow-hidden rounded-[28px] font-['Cairo',sans-serif] text-[#FCF6EE] shadow-[0_24px_70px_rgba(0,0,0,0.55)] ring-1 ring-[#2AC3BB]/25 ${className}`}
      style={{ background: `linear-gradient(165deg, ${backdrop.blobs[0]} 0%, #0a2a28 46%, #061d1d 100%)` }}
    >
      {/* Round backdrop: the topic's own light, drifting colour and a dot field */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(120% 75% at 85% -10%, ${backdrop.blobs[0]}bb, rgba(6,29,29,0) 60%), radial-gradient(110% 70% at 8% 108%, ${backdrop.blobs[1]}aa, rgba(6,29,29,0) 62%)`,
        }}
      />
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
            <h2 className="text-[17px] font-black leading-tight">كلمة السر</h2>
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

        {/* The round's own line, full width under the header: the level chip and the
            topic each keep their own space, so the chip never sits on the topic's
            letters and a long topic drops to its own line instead of colliding. */}
        <p
          className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]"
          data-testid="sw-round-line"
        >
          <span
            data-testid="sw-level"
            className="shrink-0 rounded-md bg-[#2AC3BB]/15 px-1.5 py-0.5 font-black text-[#2AC3BB]"
          >
            المستوى {round.level}
          </span>
          <span data-testid="sw-category" className="whitespace-nowrap">{round.category}</span>
        </p>

        {/* The picture hangs in a frame of its own. The art is a portrait
            illustration, so the frame is portrait too and the whole picture shows:
            nothing of it runs behind the card any more. */}
        {art ? (
          <div
            className="mx-auto mt-3 w-[128px] rounded-2xl border-2 border-[#2AC3BB]/45 bg-[#031717] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_8px_18px_-12px_rgba(0,0,0,0.8)]"
            data-testid="sw-frame"
          >
            <img
              src={art}
              alt=""
              data-testid="sw-picture"
              className="aspect-[3/4] w-full rounded-xl object-cover"
              decoding="async"
            />
          </div>
        ) : null}

        <p className="mt-2 text-center text-[11px] font-black tracking-wider text-[#2AC3BB]" data-testid="sw-letter-count">
          {round.word.length} حروف
        </p>

        {/* The word being built, right to left */}
        <div className="mt-3 flex items-center justify-center gap-1.5" data-testid="sw-slots">
          {slots.map((letter, i) => {
            const isLocked = locked[i];
            const isFilled = letter !== null;
            return (
              <button
                key={i}
                type="button"
                data-slot={i}
                data-testid={`sw-slot-${i}`}
                onClick={() => takeBack(i)}
                aria-label={isFilled ? `شيل الحرف ${letter}` : `خانة ${i + 1} فاضية`}
                className={`flex h-11 w-10 items-center justify-center rounded-xl text-[20px] font-black transition-colors ${
                  isLocked
                    ? 'bg-[#2AC3BB] text-[#04231f] ring-1 ring-[#FBDFC7]/60'
                    : isFilled
                      ? 'bg-[#FBDFC7] text-[#072424] ring-1 ring-white/40'
                      : wrongAttempt
                        ? 'bg-[#EE8361]/25 text-transparent ring-1 ring-inset ring-[#EE8361]'
                        : 'bg-[#031717]/80 text-transparent ring-1 ring-inset ring-[#2AC3BB]/35'
                }`}
              >
                {letter ?? '•'}
              </button>
            );
          })}
        </div>

        {/* The box of scrambled letters */}
        <div
          ref={boxRef}
          data-testid="sw-box"
          className="mx-auto mt-3 grid w-full max-w-[286px] touch-manipulation select-none grid-cols-3 gap-2 rounded-2xl border border-white/15 bg-white/[0.07] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-8px_24px_rgba(0,0,0,0.35),0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-[2px]"
        >
          {round.tiles.map((letter, i) => {
            const used = slotTiles.includes(i);
            return (
              <button
                key={`${letter}-${i}`}
                type="button"
                data-tile={i}
                data-testid={`sw-tile-${i}`}
                onClick={() => placeTile(i)}
                disabled={used || phase !== 'play'}
                aria-label={used ? `الحرف ${letter} اتحط في الكلمة` : `الحرف ${letter}`}
                className={`flex aspect-square items-center justify-center rounded-xl text-[26px] font-black transition-all ${
                  used
                    ? // A spent letter: the tile goes hollow and the letter drops to
                      // the card's muted tone, so it reads as used and still legible.
                      'scale-[0.94] bg-transparent text-[#8BAEAD] ring-1 ring-inset ring-[#2AC3BB]/25'
                    : 'bg-[#0C3232] text-[#FCF6EE] ring-1 ring-inset ring-[#2AC3BB]/25 hover:bg-[#0F3C3C] active:scale-95'
                }`}
              >
                {letter}
              </button>
            );
          })}
        </div>

        {/* Controls */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleHint}
            disabled={!canHint}
            data-testid="sw-hint"
            className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#EE8361] px-3 py-2.5 text-[13px] font-black text-[#072424] transition-transform active:scale-[0.98] disabled:bg-[#0C3232] disabled:text-[#8BAEAD]"
          >
            <Lightbulb className="h-4 w-4" strokeWidth={2.6} />
            <span>اكشف حرف</span>
            <span className="font-mono text-[11px] opacity-70">−{HINT_COST_POINTS}</span>
          </button>
          <button
            type="button"
            onClick={clearSlots}
            disabled={phase !== 'play' || filled === 0}
            data-testid="sw-clear"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0C3232] px-3 py-2.5 text-[13px] font-black text-[#FBDFC7] ring-1 ring-inset ring-[#2AC3BB]/25 transition-transform active:scale-[0.98] disabled:text-[#8BAEAD]/60"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={2.6} />
            <span>امسح</span>
          </button>
        </div>

        {/* The riddle is the last thing on the card, and it only shows once every
            letter is placed: the picture and the letter count are the clue until then. */}
        {rowCompleted && phase === 'play' && (
          <div
            ref={riddleRef}
            className="mt-3 rounded-2xl border border-[#EE8361]/45 bg-[#031717]/85 px-3 py-2 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            data-testid="sw-riddle"
          >
            <p className="text-[10px] font-black tracking-wider text-[#EE8361]">الفزورة</p>
            <p className="mt-0.5 text-[13px] font-black leading-snug text-[#FBDFC7]">{round.clue}</p>
          </div>
        )}

        {filled === 0 && cleared === 0 && phase === 'play' && (
          <p className="mt-2 text-center text-[11px] font-semibold text-[#FBDFC7]/85 [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
            دوس على الحروف بالترتيب، من اليمين للشمال
          </p>
        )}

        {wrongAttempt && (
          <p className="mt-2 text-center text-[11px] font-bold text-[#EE8361]" data-testid="sw-wrong">
            مش الكلمة، جرّب ترتيب تاني
          </p>
        )}

        <div className="mt-2 flex items-center justify-between border-t border-[#2AC3BB]/25 pt-2 text-[11px] font-bold text-[#FBDFC7] [text-shadow:0_1px_3px_rgba(0,0,0,0.72)]">
          <span>
            {allowance
              ? `محاولات النهارده: ${allowance.remainingPlays} من ${allowance.maxDailyPlays}`
              : 'محاولات النهارده: …'}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="font-mono tabular-nums" data-testid="sw-score">
              {runScore}
            </span>
            <span>نقطة</span>
            {cleared > 0 && <span className="text-[#2AC3BB]">خلصت {cleared} كلمة</span>}
          </span>
        </div>
      </div>

      {phase === 'done' && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-y-auto bg-[#031717]/95 px-6 py-5 text-center backdrop-blur-sm"
          data-testid="sw-done"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#007472] text-[#FBDFC7] ring-1 ring-[#2AC3BB]/50">
            {solved ? (
              <Trophy className="h-7 w-7" strokeWidth={2.2} />
            ) : (
              <Clock className="h-7 w-7" strokeWidth={2.2} />
            )}
          </div>
          <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-bold tracking-widest text-[#8BAEAD]">
            <span>المستوى {round.level}</span>
            <span>{round.category}</span>
          </div>
          <div className="mt-1 text-[34px] font-black leading-tight text-[#FBDFC7]" data-testid="sw-answer">
            {round.word}
          </div>
          <div className="mt-1 max-w-[260px] text-[11px] font-semibold leading-snug text-[#8BAEAD]">
            {round.clue}
          </div>
          <div className="mt-1 font-mono text-[15px] font-black text-[#FCF6EE]">
            {solved ? `${roundScore} نقطة` : 'الوقت خلص'}
          </div>
          <div className="mt-1 flex items-center justify-center gap-2 text-[12px] font-semibold text-[#8BAEAD]">
            <span>{wordPoints(round.word)} نقطة للكلمة</span>
            <span>مجموع الرحلة {runScore} نقطة</span>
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
            onClick={() => startRound(levelNumber + 1)}
            disabled={!canContinue}
            data-testid="sw-next"
            className="mt-4 flex w-full max-w-[280px] items-center justify-center gap-1 rounded-xl bg-[#2AC3BB] py-3 text-[15px] font-black text-[#072424] active:scale-[0.98] disabled:bg-[#0C3232] disabled:text-[#8BAEAD]"
          >
            <span>{canContinue ? `المستوى ${round.level + 1}` : 'خلصت محاولات النهارده'}</span>
            <ChevronLeft className="h-4 w-4" strokeWidth={3} />
          </button>

          <button
            type="button"
            onClick={finishAndClose}
            data-testid="sw-done-btn"
            className="mt-2 flex w-full max-w-[280px] items-center justify-center gap-1 rounded-xl bg-[#EE8361] py-3 text-[15px] font-black text-[#072424] active:scale-[0.98]"
          >
            <Check className="h-4 w-4" strokeWidth={3} />
            <span>تم</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default SecretWordGame;
