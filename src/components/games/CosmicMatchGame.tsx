import { COSMIC_THEMES, themeById } from '../../data/gameLevels';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  RotateCcw,
  Gem,
  Star,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { cosmicMatchPairScore, generateMemoryCards, MemoryCard } from '../../lib/miniGamesEngine';
import { claimGamePlay, fetchGameAllowance, playRefusalNote, type GameAllowance } from '../../lib/miniGamesServer';
import { speedStars, speedSummary, speedTier as speedTierFor, type SpeedTier } from '../../lib/speedScore';
import { playNotificationSound } from '../../lib/sound';

// A read that never answers must not leave the attempts tile on a verifying label for a whole
// round. Eight seconds is well past a healthy round trip and short enough to correct inside one.
const ALLOWANCE_READ_TIMEOUT_MS = 8000;

export interface CosmicMatchGameProps {
  onClose?: () => void;
  onComplete?: (rewards: { coins: number; xp: number }) => void;
  userId?: string;
  initialSeed?: number;
  className?: string;
}

export const CosmicMatchGame: React.FC<CosmicMatchGameProps> = ({
  onClose,
  onComplete,
  userId = 'guest-player',
  initialSeed,
  className = '',
}) => {
  // Game session cards
  const [cards, setCards] = useState<MemoryCard[]>(() => generateMemoryCards(initialSeed));
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [matchedPairIds, setMatchedPairIds] = useState<Set<string>>(new Set());
  const [isLocked, setIsLocked] = useState(false);

  // Score & Performance
  const [movesCount, setMovesCount] = useState(0);
  const [combo, setCombo] = useState(1);
  const [maxCombo, setMaxCombo] = useState(1);
  const [score, setScore] = useState(0);

  // 45-second Timer countdown
  const [timeLeft, setTimeLeft] = useState(45);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const timerRef = useRef<any>(null);

  // Plays left today, as the database counts them. A null allowance is not enough to render:
  // "still reading" and "could not read" are different screens, so the read carries its own state.
  const [allowance, setAllowance] = useState<GameAllowance | null>(null);
  const [allowanceRead, setAllowanceRead] = useState<'loading' | 'ready' | 'failed'>('loading');

  // Rewards state: what the database paid for the run, nothing computed here.
  const [earnedRewards, setEarnedRewards] = useState<{ coins: number; xp: number } | null>(null);
  const [rewardNote, setRewardNote] = useState<string | null>(null);
  const [speedTier, setSpeedTier] = useState<SpeedTier>('slow');

  // Sound effect helper
  const playSound = useCallback((type: 'success' | 'chime' | 'tap') => {
    try {
      playNotificationSound(type);
    } catch {}
  }, []);

  // Timer countdown hook
  useEffect(() => {
    if (isVictory || isGameOver) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setIsGameOver(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isVictory, isGameOver]);

  // The server owns the day's remaining plays. The read answers with the number, or it gives up and
  // says it could not read them; it never sits on a verifying label for the length of a round. It
  // runs on mount as well as on a restart, because the first round a player sees is the one that
  // used to show the verifying label for its whole forty-five seconds.
  const readAllowance = useCallback(() => {
    let live = true;
    const settle = (serverAllowance: GameAllowance | null) => {
      if (!live) return;
      setAllowance(serverAllowance);
      setAllowanceRead(serverAllowance ? 'ready' : 'failed');
    };
    setAllowanceRead('loading');
    const giveUp = window.setTimeout(() => settle(null), ALLOWANCE_READ_TIMEOUT_MS);
    void fetchGameAllowance('cosmic_match')
      .then(settle)
      .catch(() => settle(null))
      .finally(() => window.clearTimeout(giveUp));
    return () => {
      live = false;
      window.clearTimeout(giveUp);
    };
  }, []);

  useEffect(() => readAllowance(), [readAllowance]);

  // Restart game
  const handleRestart = useCallback(() => {
    setCards(generateMemoryCards());
    setFlippedIndices([]);
    setMatchedPairIds(new Set());
    setIsLocked(false);
    setMovesCount(0);
    setCombo(1);
    setMaxCombo(1);
    setScore(0);
    setTimeLeft(45);
    setIsGameOver(false);
    setIsVictory(false);
    setEarnedRewards(null);
    setRewardNote(null);
    readAllowance();
  }, [userId, readAllowance]);

  // Handle card click
  const handleCardClick = (index: number) => {
    if (isLocked || isGameOver || isVictory) return;
    if (flippedIndices.includes(index)) return;
    if (matchedPairIds.has(cards[index].pairId)) return;

    playSound('tap');

    const nextFlipped = [...flippedIndices, index];
    setFlippedIndices(nextFlipped);

    // If 2 cards are flipped, evaluate match
    if (nextFlipped.length === 2) {
      setIsLocked(true);
      setMovesCount((prev) => prev + 1);

      const [firstIdx, secondIdx] = nextFlipped;
      const firstCard = cards[firstIdx];
      const secondCard = cards[secondIdx];

      if (firstCard.pairId === secondCard.pairId) {
        // MATCH!
        playSound('chime');
        const nextMatched = new Set(matchedPairIds);
        nextMatched.add(firstCard.pairId);
        setMatchedPairIds(nextMatched);

        const currentCombo = combo;
        const newScore = score + cosmicMatchPairScore(currentCombo, timeLeft);
        setScore(newScore);

        const nextCombo = combo + 1;
        setCombo(nextCombo);
        if (nextCombo > maxCombo) {
          setMaxCombo(nextCombo);
        }

        setFlippedIndices([]);
        setIsLocked(false);

        // Check Victory (All 6 pairs matched)
        if (nextMatched.size === 6) {
          handleVictory(newScore);
        }
      } else {
        // NO MATCH -> reset combo & flip back after delay
        setCombo(1);
        setTimeout(() => {
          setFlippedIndices([]);
          setIsLocked(false);
        }, 800);
      }
    }
  };

  // Handle Victory Celebration
  const handleVictory = (finalScore: number) => {
    setIsVictory(true);
    playSound('success');

    // Confetti burst
    try {
      confetti({
        particleCount: 80,
        spread: 90,
        origin: { y: 0.6 },
        colors: ['#007472', '#2AC3BB', '#EE8361', '#FBDFC7', '#FCF6EE'],
      });
    } catch {}

    // The speed only decides the score; the database turns the score into coins
    // and XP and pays them, so the numbers below are the ones it returned.
    const tier = speedTierFor(45 - timeLeft, 45);
    setSpeedTier(tier);
    setEarnedRewards(null);
    setRewardNote(null);

    void claimGamePlay('cosmic_match', finalScore).then((outcome) => {
      if (outcome.allowance) {
        setAllowance(outcome.allowance);
        setAllowanceRead('ready');
      }
      if (outcome.ok) {
        setEarnedRewards({ coins: outcome.coinsAwarded, xp: outcome.xpAwarded });
        setRewardNote(null);
      } else {
        setEarnedRewards({ coins: 0, xp: 0 });
        setRewardNote(playRefusalNote(outcome.reason));
      }

      // Stars for the shared bank, one award per play of the day, three a win.
      const playsToday = outcome.allowance
        ? Math.max(1, outcome.allowance.maxDailyPlays - outcome.allowance.remainingPlays)
        : 1;
      void import('../../lib/db')
        .then((m) => m.awardGameStars('cosmic_match', playsToday, speedStars(tier)))
        .catch(() => {});
    });

    if (onComplete) {
      onComplete({ coins: 0, xp: 0 });
    }
  };

  // Render card educational icon
  const renderCardIcon = (iconName: string) => {
    switch (iconName) {
      case 'Star':
        return <Star className="w-9 h-9 text-amber-500 fill-amber-400 drop-shadow" />;
      case 'Trophy':
        return <Trophy className="w-9 h-9 text-amber-500 fill-amber-400 drop-shadow" />;
      case 'Gem':
        return <Gem className="w-9 h-9 text-[#2AC3BB] fill-[#2AC3BB]/40 drop-shadow" />;
      case 'BookOpen':
        return <BookOpen className="w-9 h-9 text-[#007472] fill-[#2AC3BB]/20 drop-shadow" />;
      case 'Crown':
        return <Crown className="w-9 h-9 text-amber-500 fill-amber-400 drop-shadow" />;
      case 'Flame':
        return <Flame className="w-9 h-9 text-[#EE8361] fill-[#EE8361]/80 drop-shadow" />;
      default:
        return <Gem className="w-9 h-9 text-[#2AC3BB]" />;
    }
  };

  return (
    <div
      dir="rtl"
      className={`w-full max-w-2xl mx-auto rounded-3xl text-[#FCF6EE] border border-[#2AC3BB]/30 shadow-2xl p-5 md:p-7 relative overflow-hidden select-none ${className}`}
      style={{ background: 'linear-gradient(160deg, #0f5f5b 0%, #0a2f2d 48%, #061d1d 100%)' }}
    >
      {/* Topic field: a lit gradient wash plus two drifting shapes */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: 'radial-gradient(120% 78% at 82% -8%, rgba(42,195,187,0.42), rgba(6,29,29,0) 62%), radial-gradient(110% 70% at 6% 106%, rgba(238,131,97,0.30), rgba(6,29,29,0) 64%)' }}
      />
      {themeById(COSMIC_THEMES, 'cosmic')?.background ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <img
            src={themeById(COSMIC_THEMES, 'cosmic')!.background as string}
            alt=""
            className="h-full w-full object-cover"
            style={{ opacity: 0.9 }}
            decoding="async"
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(to bottom, rgba(6,29,29,0.96) 0%, rgba(6,29,29,0.8) 17%, rgba(6,29,29,0.2) 34%, rgba(6,29,29,0) 48%), linear-gradient(to top, rgba(6,29,29,0.96) 0%, rgba(6,29,29,0.82) 15%, rgba(6,29,29,0.2) 32%, rgba(6,29,29,0) 46%)',
            }}
          />
        </div>
      ) : null}
      <span className="sw-blob sw-blob-a" style={{ top: '-16%', right: '-14%', width: 300, height: 300, opacity: 0.6, background: 'radial-gradient(circle, #2AC3BB, transparent 62%)' }} />
      <span className="sw-blob sw-blob-b" style={{ bottom: '-22%', left: '-16%', width: 280, height: 280, opacity: 0.45, background: 'radial-gradient(circle, #EE8361, transparent 64%)' }} />

      {/* Header bar */}
      <div className="relative flex items-center justify-between mb-5 pb-4 border-b border-[#2AC3BB]/20">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#007472] border border-[#2AC3BB]/40 flex items-center justify-center text-[#2AC3BB] shadow-inner">
            <Gem className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-bold tracking-tight text-[#FCF6EE]">
              طابق الذاكرة الكونية
            </h2>
            <p className="text-xs text-[#2AC3BB]">
              طابق أزواج الرموز الستة قبل نفاد 45 ثانية!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onClose && (
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Stats and status bar */}
      {/* Two rows of two on a phone: four tiles across at 390px crushed each label into a
          letter-per-line column, so the count only goes to four across once there is room. */}
      <div className="relative grid grid-cols-2 gap-2 sm:grid-cols-4 md:gap-3 mb-5">
        {/* Timer */}
        <div
          className={`flex items-center gap-2 p-2.5 rounded-2xl border transition-all ${
            timeLeft <= 10
              ? 'bg-[#EE8361]/20 border-[#EE8361] text-[#EE8361] animate-pulse'
              : 'bg-[#007472]/40 border-[#2AC3BB]/30 text-[#FCF6EE]'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0 text-[#2AC3BB]" />
          <div className="min-w-0">
            <div className="whitespace-nowrap text-xs text-white/60">الوقت المتبقي</div>
            {/* JetBrains Mono carries no Arabic, so a unit inside it falls back to the system
                monospace and breaks the joins; the digits keep the mono face, the unit does not. */}
            <div className="whitespace-nowrap text-sm md:text-base font-bold">
              <span className="font-mono tabular-nums">{timeLeft}</span> ثانية
            </div>
          </div>
        </div>

        {/* Matches */}
        <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-[#007472]/40 border border-[#2AC3BB]/30">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#2AC3BB]" />
          <div className="min-w-0">
            <div className="whitespace-nowrap text-xs text-white/60">الأزواج المكتملة</div>
            <div className="whitespace-nowrap text-sm md:text-base font-bold font-mono">
              <span dir="ltr">{matchedPairIds.size} / 6</span>
            </div>
          </div>
        </div>

        {/* Combo */}
        <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-[#007472]/40 border border-[#2AC3BB]/30">
          <Zap className="w-4 h-4 shrink-0 text-[#EE8361]" />
          <div className="min-w-0">
            <div className="whitespace-nowrap text-xs text-white/60">مضاعف الكومبو</div>
            <div className="whitespace-nowrap text-sm md:text-base font-bold font-mono text-[#EE8361]">
              x{combo}{combo > 1 && <Flame className="ms-1 inline h-3.5 w-3.5 text-[#EE8361]" aria-hidden="true" />}
            </div>
          </div>
        </div>

        {/* Daily Allowance */}
        <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-[#007472]/40 border border-[#2AC3BB]/30">
          <Award className="w-4 h-4 shrink-0 text-[#FBDFC7]" />
          <div className="min-w-0">
            <div className="whitespace-nowrap text-xs text-white/60">المحاولات اليومية</div>
            <div className="whitespace-nowrap text-sm md:text-base font-bold text-[#FBDFC7]">
              {allowance ? (
                <span className="font-mono tabular-nums" dir="ltr">
                  {allowance.remainingPlays} / {allowance.maxDailyPlays}
                </span>
              ) : allowanceRead === 'failed' ? (
                <span data-testid="cm-allowance-unread" className="text-[#EE8361]">تعذر التحقق</span>
              ) : (
                'جارٍ التحقق…'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4x3 Card Flip Grid */}
      <div
        className="relative grid grid-cols-4 gap-2.5 md:gap-3.5 mb-5 rounded-2xl border border-[#2AC3BB]/35 bg-[#04191a]/70 p-2.5 shadow-[inset_0_2px_18px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08),0_12px_34px_rgba(0,0,0,0.45)] backdrop-blur-[2px]"
        style={{ perspective: '1200px' }}
      >
        {cards.map((card, index) => {
          const isFlipped = flippedIndices.includes(index) || matchedPairIds.has(card.pairId);
          const isMatched = matchedPairIds.has(card.pairId);

          return (
            <div
              key={card.id}
              onClick={() => handleCardClick(index)}
              className="h-24 sm:h-28 md:h-32 relative cursor-pointer select-none transition-transform duration-200 active:scale-95"
            >
              <div
                className="w-full h-full relative transition-transform duration-500"
                style={{
                  transformStyle: 'preserve-3d',
                  transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                }}
              >
                {/* Card Back (Petrol #007472 background) */}
                <div
                  className="absolute inset-0 w-full h-full rounded-2xl border-2 border-[#2AC3BB]/55 flex flex-col items-center justify-center p-2 shadow-[0_6px_16px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)] hover:border-[#2AC3BB] hover:shadow-[0_0_15px_rgba(42,195,187,0.3)] transition-all"
                  style={{ backfaceVisibility: 'hidden', background: 'linear-gradient(150deg, #007472 0%, #005E5C 55%, #00534f 100%)' }}
                >
                  <div className="w-10 h-10 rounded-xl bg-[#072424]/40 border border-[#2AC3BB]/30 flex items-center justify-center text-[#2AC3BB]">
                    <Gem className="w-5 h-5 text-[#2AC3BB]/80" />
                  </div>
                  <span className="text-xs text-[#FCF6EE] font-medium mt-1">كويز سبيس</span>
                </div>

                {/* Card Front (Ivory #FCF6EE front with Bright Teal #2AC3BB border) */}
                <div
                  className={`absolute inset-0 w-full h-full rounded-2xl bg-[#FCF6EE] text-[#072424] flex flex-col items-center justify-center p-2 shadow-lg transition-all ${
                    isMatched
                      ? 'border-3 border-[#2AC3BB] shadow-[0_0_20px_rgba(42,195,187,0.6)] ring-2 ring-[#2AC3BB]/40 bg-gradient-to-b from-[#FCF6EE] to-[#FBDFC7]/40'
                      : 'border-2 border-[#2AC3BB]'
                  }`}
                  style={{
                    backfaceVisibility: 'hidden',
                    transform: 'rotateY(180deg)',
                  }}
                >
                  <div className="transform transition-transform group-hover:scale-110">
                    {renderCardIcon(card.icon)}
                  </div>
                  <span className="text-xs font-bold text-[#007472] mt-1.5 text-center leading-tight">
                    {card.label}
                  </span>
                  {isMatched && (
                    <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#2AC3BB] flex items-center justify-center text-white">
                      <CheckCircle2 className="w-3 h-3 text-[#072424]" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer controls */}
      <div className="flex items-center justify-between text-xs text-white/60 pt-2 border-t border-[#2AC3BB]/15">
        <span>عدد الحركات: <strong className="text-white font-mono">{movesCount}</strong></span>
        <span>أعلى كومبو: <strong className="text-[#EE8361] font-mono">x{maxCombo}</strong></span>
        <button
          onClick={handleRestart}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white transition text-xs"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>إعادة تشغيل</span>
        </button>
      </div>

      {/* Victory Dialog */}
      {isVictory && (
        <div className="absolute inset-0 z-20 bg-[#072424]/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="w-full max-w-sm rounded-3xl bg-[#007472] border-2 border-[#2AC3BB] p-6 text-center text-[#FCF6EE] shadow-2xl relative overflow-hidden">
            <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-[#2AC3BB]/20 border border-[#2AC3BB] flex items-center justify-center text-amber-400 shadow-inner">
              <Trophy className="w-9 h-9 fill-amber-400" />
            </div>

            <h3 className="text-2xl font-black mb-1">نصر باهر!</h3>
            <p className="text-xs text-[#FBDFC7] mb-2">
              أتممت مطابقة جميع البطاقات في {45 - timeLeft} ثانية فقط!
            </p>
            <div className="mb-4 flex flex-wrap items-center justify-center gap-2 text-[11px] font-black">
              <span className="rounded-full bg-[#2AC3BB]/15 px-3 py-1 text-[#2AC3BB]" data-testid="cm-speed">
                {speedSummary(speedTier)}
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-white/80" data-testid="cm-attempts">
                محاولاتك النهارده:{' '}
                {allowance
                  ? `${allowance.maxDailyPlays - allowance.remainingPlays} من ${allowance.maxDailyPlays}`
                  : allowanceRead === 'failed'
                    ? 'تعذر التحقق'
                    : 'جارٍ التحقق…'}
              </span>
            </div>

            {/* Reward badges */}
            <div className="grid grid-cols-2 gap-3 mb-5">
              <div className="p-3 rounded-2xl bg-[#072424]/60 border border-[#2AC3BB]/40">
                <div className="text-xs text-[#2AC3BB]">العملات المكتسبة</div>
                <div className="text-xl font-bold text-amber-300 font-mono">
                  {earnedRewards ? `+${earnedRewards.coins} عملة` : '…'}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#072424]/60 border border-[#2AC3BB]/40">
                <div className="text-xs text-[#2AC3BB]">نقاط الخبرة</div>
                <div className="text-xl font-bold text-[#2AC3BB] font-mono">
                  {earnedRewards ? `+${earnedRewards.xp} XP` : '…'}
                </div>
              </div>
            </div>

            {rewardNote && (
              <p className="mb-4 text-center text-[11px] font-bold text-[#FBDFC7]">{rewardNote}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={handleRestart}
                className="flex-1 py-3 rounded-2xl bg-[#2AC3BB] text-[#072424] font-bold text-sm hover:brightness-110 active:scale-95 transition shadow-lg"
              >
                العب مرة أخرى
              </button>
              {onClose && (
                <button
                  onClick={onClose}
                  className="px-4 py-3 rounded-2xl bg-white/10 text-white font-medium text-sm hover:bg-white/20 transition"
                >
                  إنهاء
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Game Over Dialog */}
      {isGameOver && !isVictory && (
        <div className="absolute inset-0 z-20 bg-[#072424]/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="w-full max-w-sm rounded-3xl bg-[#072424] border-2 border-[#EE8361] p-6 text-center text-[#FCF6EE] shadow-2xl">
            <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-[#EE8361]/20 border border-[#EE8361] flex items-center justify-center text-[#EE8361]">
              <Clock className="w-9 h-9" />
            </div>

            <h3 className="text-2xl font-black mb-1 text-[#EE8361]">انتهى الوقت! ⏳</h3>
            <p className="text-xs text-white/70 mb-5">
              لم تتمكن من مطابقة جميع البطاقات في 45 ثانية. حاول مجدداً بسرعة أكبر!
            </p>

            <div className="flex gap-2">
              <button
                onClick={handleRestart}
                className="flex-1 py-3 rounded-2xl bg-[#EE8361] text-white font-bold text-sm hover:brightness-110 active:scale-95 transition shadow-lg"
              >
                إعادة المحاولة
              </button>
              {onClose && (
                <button
                  onClick={onClose}
                  className="px-4 py-3 rounded-2xl bg-white/10 text-white font-medium text-sm hover:bg-white/20 transition"
                >
                  إغلاق
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
