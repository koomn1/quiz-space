import React, { useCallback, useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import {
  Gamepad2,
  Gift,
  RotateCw,
  Brain,
  KeyRound,
  Trophy,
  ArrowLeft,
  ShoppingBag,
  Star,
  Zap,
  Flame,
  Award,
  RefreshCw,
} from 'lucide-react';
import { QuizSpacePointsToken, QuizSpaceCoinsToken, QuizSpaceXpToken } from '../brand/QuizSpaceTokens';
import { Cosmo3DGuide } from '../cosmo/Cosmo3DGuide';
import { GAME_ART } from '../../data/gameLevels';
import { backdropStyle, useNarrowLayout } from '../../lib/gameBackdrop';
import { MysteryChestRoom } from './MysteryChestRoom';
import { DailySpinWheel } from '../games/DailySpinWheel';
import { SecretWordGame } from '../games/SecretWordGame';
import { CosmicMatchGame } from '../games/CosmicMatchGame';
import { VipLeaderboardPodium } from './VipLeaderboardPodium';
import { LevelProgressRail } from './LevelProgressRail';
import { getRewardsSummary, getUserProfileStats } from '../../lib/db';
import { playerStatsFromUserStats, PLAYER_STATS_UPDATED } from '../../lib/playerStats';
import { RewardsSummary } from '../../types';

export type ArcadeRoom = 'lobby' | 'chest' | 'spin' | 'secret' | 'memory' | 'leaderboard';

interface ArcadeHubProps {
  userId: string;
  onOpenStore?: () => void;
  initialRoom?: ArcadeRoom;
}

export const ArcadeHub: React.FC<ArcadeHubProps> = ({
  userId,
  onOpenStore,
  initialRoom = 'lobby',
}) => {
  const [currentRoom, setCurrentRoom] = useState<ArcadeRoom>(initialRoom);
  const [summary, setSummary] = useState<RewardsSummary | null>(null);
  // null means "not known yet". It is never 0: a read that failed has to look different from a
  // balance that really is zero, or the HUD prints a number nobody measured.
  const [userCoins, setUserCoins] = useState<number | null>(null);
  const [userPoints, setUserPoints] = useState<number | null>(null);
  const [userLevel, setUserLevel] = useState<number | null>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [statsAttempt, setStatsAttempt] = useState(0);
  // null = still checking; the lobby must never advertise the gift as available
  // before the reward summary says so.
  const [isDailyClaimed, setIsDailyClaimed] = useState<boolean | null>(null);
  const roomContainerRef = useRef<HTMLDivElement>(null);

  // The three pills come from one read: the same profile row the profile page and the board use.
  // The reward summary is still fetched, but only for the chest and the challenge panels, so a
  // failure there can no longer zero the HUD. When the read fails the pills show a dash and a
  // retry instead of Lv.1 / 0 / 0, which is what a signed-in visitor saw for a whole session
  // after one request came back empty.
  const refreshBalances = useCallback(() => {
    if (!userId) return;
    let cancelled = false;
    void Promise.allSettled([getUserProfileStats(userId), getRewardsSummary(userId)]).then(([profileResult, summaryResult]) => {
      if (cancelled) return;
      const stats = profileResult.status === 'fulfilled' ? profileResult.value : null;
      const sum = summaryResult.status === 'fulfilled' ? summaryResult.value : null;
      // A read that came back without the three numbers is not a balance of zero. The profile row
      // can answer for the name and the avatar while the balances it carries are missing, and a HUD
      // that prints 0 there is showing a number nobody measured (live: Lv.1 / 0 / 0 on an account
      // holding 2,009 points and 260 coins). Those three stay unknown until a read actually carries
      // them, and the retry appears meanwhile.
      const known = Boolean(stats) && !stats?.loadFailed;
      const carriesBalances = typeof stats?.points === 'number' && typeof stats?.coins === 'number';
      if (known && stats && carriesBalances) {
        const canonical = playerStatsFromUserStats(stats);
        if (canonical) {
          setUserPoints(canonical.points);
          setUserCoins(canonical.coins);
          setUserLevel(canonical.level);
        }
      }
      setStatsFailed(!known || !carriesBalances);
      if (sum && !sum.loadFailed) {
        setSummary(sum);
        setIsDailyClaimed(Boolean(sum.dailyGift?.claimed));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => refreshBalances(), [refreshBalances, statsAttempt]);

  // A game, the chest or the store changed the balance: read it again instead of keeping a
  // number this HUD can no longer vouch for.
  useEffect(() => {
    const onUpdated = () => refreshBalances();
    window.addEventListener(PLAYER_STATS_UPDATED, onUpdated);
    return () => window.removeEventListener(PLAYER_STATS_UPDATED, onUpdated);
  }, [refreshBalances]);

  // Smooth GSAP Room Transition
  const navigateToRoom = (newRoom: ArcadeRoom) => {
    if (roomContainerRef.current) {
      gsap.to(roomContainerRef.current, {
        opacity: 0,
        y: -10,
        duration: 0.2,
        ease: 'power2.in',
        onComplete: () => {
          setCurrentRoom(newRoom);
          gsap.fromTo(
            roomContainerRef.current,
            { opacity: 0, y: 15 },
            { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }
          );
        },
      });
    } else {
      setCurrentRoom(newRoom);
    }
  };

  // The chest hands back what the database paid; the HUD reads the balance again
  // instead of adding anything on this side.
  const handleRewardClaimed = () => {
    setIsDailyClaimed(true);
    refreshBalances();
  };

  const narrow = useNarrowLayout();
  const arcadeArt = narrow ? GAME_ART.arcade.artNarrow ?? GAME_ART.arcade.art : GAME_ART.arcade.art;

  return (
    <div className="qs-dark-surface w-full min-h-[700px] select-none text-[#FCF6EE] overflow-clip rounded-3xl" style={backdropStyle(arcadeArt, GAME_ART.arcade.gradient)}>
      {/* Top Arcade Player HUD Bar */}
      <div className="sticky top-0 z-30 mb-4 flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-[#2AC3BB]/30 qs-light-card bg-[#031717]/90 px-2.5 py-2 backdrop-blur-xl shadow-[0_16px_40px_-28px_rgba(42,195,187,0.5)] sm:mb-6 sm:gap-3 sm:px-4 sm:py-3">
        {/* Back / Title */}
        <div className="flex min-w-0 items-center gap-3">
          {currentRoom !== 'lobby' ? (
            <button
              onClick={() => navigateToRoom('lobby')}
              aria-label="الردهة الرئيسية"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2AC3BB]/20 px-2 py-1.5 text-xs font-black text-[#007472] hover:bg-[#2AC3BB]/30 transition active:scale-95 cursor-pointer dark:text-[#2AC3BB] sm:px-3"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">الردهة الرئيسية</span>
            </button>
          ) : (
            <div data-guide="games-hub-head" className="hidden items-center gap-2 text-xs font-black text-[#2AC3BB] sm:flex sm:text-sm">
              <Gamepad2 className="h-5 w-5 text-[#EE8361]" />
              <span>ردهة ألعاب ومكافآت QuizSpace</span>
            </div>
          )}
        </div>

        {/* Live Player Tokens & Currency */}
        <div data-guide="games-stats" className="flex min-w-0 flex-nowrap items-center gap-1 sm:gap-3">
          {/* Level Pill */}
          <div className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#007472]/60 bg-[#007472]/30 px-2 py-1 text-[11px] font-black text-[#FCF6EE] sm:gap-1.5 sm:px-3 sm:text-xs">
            <QuizSpaceXpToken className="h-3.5 w-3.5" />
            <span>Lv.{userLevel === null ? '—' : userLevel}</span>
          </div>

          {/* Points Pill */}
          <div className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#2AC3BB]/40 bg-[#2AC3BB]/15 px-2 py-1 text-[11px] font-black text-[#007472] dark:text-[#2AC3BB] sm:gap-1.5 sm:px-3 sm:text-xs">
            <QuizSpacePointsToken className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">{userPoints === null ? '—' : userPoints.toLocaleString('en-US')}</span>
            <span className="hidden text-xs text-[#007472]/80 dark:text-[#2AC3BB]/80 sm:inline">نقطة</span>
          </div>

          {/* Coins Pill */}
          <div className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-black text-amber-700 dark:text-amber-300 sm:gap-1.5 sm:px-3 sm:text-xs">
            <QuizSpaceCoinsToken className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums">{userCoins === null ? '—' : userCoins.toLocaleString('en-US')}</span>
            <span className="hidden text-xs text-amber-700/80 dark:text-amber-300/80 sm:inline">عملة</span>
          </div>

          {/* The read failed: say so and offer the retry, rather than leave three dashes with no
              way forward. */}
          {statsFailed && (
            <button
              type="button"
              onClick={() => setStatsAttempt((n) => n + 1)}
              data-testid="games-stats-retry"
              title="تعذّر قراءة رصيدك الآن"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-400/60 bg-amber-400/15 px-2.5 py-1 text-xs font-black text-amber-800 dark:text-amber-200 hover:bg-amber-400/25 transition active:scale-95 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}

          {/* Store button */}
          {onOpenStore && (
            <button
              onClick={onOpenStore}
              aria-label="المتجر"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#EE8361] to-[#f49d82] px-2 py-1.5 text-xs font-black text-[#031717] hover:brightness-110 active:scale-95 transition shadow-sm cursor-pointer sm:px-3"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">المتجر</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Room Viewport (Dedicated Screen per Room) */}
      <div ref={roomContainerRef} className="w-full transition-all">
        {/* ROOM 1: ARCADE LOBBY */}
        {currentRoom === 'lobby' && (
          <div className="space-y-4 sm:space-y-6">
            {/* 3D Cosmo Character Guide */}
            <Cosmo3DGuide
              onNavigateToTarget={(target) => navigateToRoom(target)}
              targetRoom="chest"
              isDailyClaimed={isDailyClaimed !== false}
            />

            {/* Game Station Portals (Arcade Machines) */}
            <div className="grid grid-cols-1 gap-5 pt-5 sm:grid-cols-2 sm:pt-0 lg:grid-cols-3">
              {/* Station 1: Daily Mystery Chest */}
              <div
                onClick={() => navigateToRoom('chest')}
                data-guide="games-chest"
                className="group qs-light-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#2AC3BB]/30 bg-gradient-to-br from-[#072424] to-[#031717] p-4 sm:p-6 shadow-[0_20px_45px_-30px_rgba(42,195,187,0.55)] transition-all hover:scale-[1.02] hover:border-[#2AC3BB] hover:shadow-[0_26px_60px_-30px_rgba(42,195,187,0.7)] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2AC3BB]/30 to-[#007472]/40 text-[#2AC3BB] group-hover:scale-110 transition-transform">
                    <Gift className="h-7 w-7 text-[#2AC3BB]" />
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-black ${
                      isDailyClaimed === null
                        ? 'bg-slate-800 text-slate-400'
                        : isDailyClaimed
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-[#2AC3BB]/20 text-[#2AC3BB] animate-pulse'
                    }`}
                  >
                    {isDailyClaimed === null ? 'جارٍ التحقق…' : isDailyClaimed ? 'تم الفتح اليوم' : 'متاح الآن!'}
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 sm:mt-5">
                  <h3 className="text-xl font-black text-[#FCF6EE]">صندوق الغموض اليومي</h3>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    افتح صندوق اليوم لكسب نقاط وعملات إضافية بضربات متتالية.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 sm:mt-6 sm:pt-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigateToRoom('chest');
                    }}
                    className="cursor-pointer text-xs font-bold text-[#007472] group-hover:translate-x-1 transition-transform dark:text-[#2AC3BB]"
                  >
                    ادخل غرفة الصندوق
                  </button>
                  <div className="flex items-center gap-1 text-xs text-amber-300 font-mono">
                    <QuizSpaceCoinsToken className="h-3.5 w-3.5" />
                    <span dir="ltr" className="inline-block">20 ~ 150</span>
                  </div>
                </div>
              </div>

              {/* Station 2: Cosmic Spin Wheel */}
              <div
                onClick={() => navigateToRoom('spin')}
                data-guide="games-wheel"
                className="group qs-light-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#EE8361]/30 bg-gradient-to-br from-[#072424] to-[#031717] p-4 sm:p-6 shadow-[0_20px_45px_-30px_rgba(238,131,97,0.5)] transition-all hover:scale-[1.02] hover:border-[#EE8361] hover:shadow-[0_26px_60px_-30px_rgba(238,131,97,0.65)] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EE8361]/30 to-[#007472]/40 text-[#EE8361] group-hover:rotate-45 transition-transform duration-500">
                    <RotateCw className="h-7 w-7 text-[#EE8361]" />
                  </div>
                  <span className="rounded-full bg-[#EE8361]/20 px-3 py-1 text-xs font-black text-[#EE8361]">
                    عجلة الحظ
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 sm:mt-5">
                  <h3 className="text-xl font-black text-[#FCF6EE]">عجلة الحظ الكونية</h3>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    دوّر العجلة مرة كل يوم واربح عملات ونقاط خبرة.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 sm:mt-6 sm:pt-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigateToRoom('spin');
                    }}
                    className="cursor-pointer text-xs font-bold text-[#007472] group-hover:translate-x-1 transition-transform dark:text-[#EE8361]"
                  >
                    ابدأ التدوير الآن
                  </button>
                  <div className="flex items-center gap-1 text-xs text-[#2AC3BB] font-mono">
                    <QuizSpaceXpToken className="h-3.5 w-3.5" />
                    <span>جوائز متنوعة</span>
                  </div>
                </div>
              </div>

              {/* Station 3: كلمة السر — build the word from a box of scrambled letters */}
              <div
                onClick={() => navigateToRoom('secret')}
                data-guide="games-secret"
                className="group qs-light-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#2AC3BB]/30 bg-gradient-to-br from-[#072424] to-[#031717] p-4 sm:p-6 shadow-[0_20px_45px_-30px_rgba(42,195,187,0.55)] transition-all hover:scale-[1.02] hover:border-[#2AC3BB] hover:shadow-[0_26px_60px_-30px_rgba(42,195,187,0.7)] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2AC3BB]/30 to-[#007472]/40 text-[#2AC3BB] group-hover:scale-110 transition-transform">
                    <KeyRound className="h-7 w-7 text-[#2AC3BB]" />
                  </div>
                  <span className="rounded-full bg-[#2AC3BB]/20 px-3 py-1 text-xs font-black text-[#2AC3BB]">
                    لعبة كلمات
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 sm:mt-5">
                  <h3 className="text-xl font-black text-[#FCF6EE]">كلمة السر</h3>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    مربّع فيه حروف متلخبطة، ودليل يقولك معنى الكلمة، ووقت بيجري. ركّب الكلمة من الحروف واكسب نقاط.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 sm:mt-6 sm:pt-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigateToRoom('secret');
                    }}
                    className="cursor-pointer text-xs font-bold text-[#007472] group-hover:translate-x-1 transition-transform dark:text-[#2AC3BB]"
                  >
                    العب كلمة السر
                  </button>
                  <div className="flex items-center gap-1 text-xs text-[#2AC3BB] font-mono">
                    <QuizSpaceXpToken className="h-3.5 w-3.5" />
                    <span>عملات وخبرة</span>
                  </div>
                </div>
              </div>

              {/* Station 4: Cosmic Memory Match */}
              <div
                onClick={() => navigateToRoom('memory')}
                data-guide="games-memory"
                className="group qs-light-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#072424] to-[#031717] p-4 sm:p-6 shadow-[0_20px_45px_-30px_rgba(245,158,11,0.5)] transition-all hover:scale-[1.02] hover:border-amber-400 hover:shadow-[0_26px_60px_-30px_rgba(245,158,11,0.65)] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/30 to-[#007472]/40 text-amber-300 group-hover:scale-110 transition-transform">
                    <Brain className="h-7 w-7 text-amber-300" />
                  </div>
                  <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-300">
                    تحدي الذاكرة
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 sm:mt-5">
                  <h3 className="text-xl font-black text-[#FCF6EE]">الذاكرة الفضائية</h3>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    طابق البطاقات في أسرع وقت مع الحفاظ على الكومبو لمضاعفة المكافأة.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 sm:mt-6 sm:pt-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigateToRoom('memory');
                    }}
                    className="cursor-pointer text-xs font-bold text-amber-300 group-hover:translate-x-1 transition-transform"
                  >
                    العب الذاكرة
                  </button>
                  <div className="flex items-center gap-1 text-xs text-amber-300 font-mono">
                    <QuizSpaceCoinsToken className="h-3.5 w-3.5" />
                    <span>عملات وخبرة</span>
                  </div>
                </div>
              </div>

              {/* Station 5: VIP Leaderboard & Levels */}
              <div
                onClick={() => navigateToRoom('leaderboard')}
                data-guide="games-leaderboard"
                className="group qs-light-card relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#007472]/30 bg-gradient-to-br from-[#072424] to-[#031717] p-4 sm:p-6 shadow-[0_20px_45px_-30px_rgba(0,116,114,0.5)] transition-all hover:scale-[1.02] hover:border-[#007472] hover:shadow-[0_26px_60px_-30px_rgba(0,116,114,0.65)] cursor-pointer sm:col-span-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2AC3BB]/30 to-[#007472]/40 text-[#007472] dark:text-[#2AC3BB] group-hover:scale-110 transition-transform">
                    <Trophy className="h-7 w-7 text-[#007472] dark:text-[#2AC3BB]" />
                  </div>
                  <span className="rounded-full bg-[#007472]/20 px-3 py-1 text-xs font-black text-[#007472] dark:text-[#2AC3BB]">
                    رتب VIP ومسار 100 ليفل
                  </span>
                </div>

                <div className="mt-3 space-y-1.5 sm:mt-5">
                  <h3 className="text-xl font-black text-[#FCF6EE]">لوحة المتصدرين ومسار المستويات</h3>
                  <p className="text-xs font-semibold text-slate-300 leading-relaxed">
                    استعرض ترتيبك بين أبطال المنصة، افتح رتب النخبة VIP ومكافآت كل ليفل حتى 100.
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 sm:mt-6 sm:pt-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigateToRoom('leaderboard');
                    }}
                    className="cursor-pointer text-xs font-bold text-[#007472] dark:text-[#2AC3BB] group-hover:translate-x-1 transition-transform"
                  >
                    عرض لوحة الصدارة والمسار
                  </button>
                  <span className="text-xs font-bold text-slate-400">تحديث أسبوعي تلقائي</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ROOM 2: DEDICATED MYSTERY CHEST ROOM */}
        {currentRoom === 'chest' && (
          <MysteryChestRoom
            isDailyClaimed={isDailyClaimed === true}
            onBackToLobby={() => navigateToRoom('lobby')}
            onRewardClaimed={handleRewardClaimed}
            streakDays={summary?.dailyStreak || 1}
            claimedReward={
              summary?.dailyGift?.points !== undefined || summary?.dailyGift?.coins !== undefined
                ? { points: Number(summary?.dailyGift?.points || 0), coins: Number(summary?.dailyGift?.coins || 0) }
                : null
            }
          />
        )}

        {/* ROOM 3: DEDICATED SPIN WHEEL ROOM */}
        {currentRoom === 'spin' && (
          <div className="relative mx-auto w-full max-w-3xl py-6 flex flex-col items-center">
            <button
              onClick={() => navigateToRoom('lobby')}
              className="self-start mb-6 inline-flex items-center gap-2 rounded-2xl border border-[#2AC3BB]/30 bg-[#072424]/80 px-4 py-2.5 text-xs font-black text-[#FCF6EE] hover:bg-[#007472] transition shadow-md cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>العودة لردهة الألعاب</span>
            </button>
            <DailySpinWheel
              userId={userId}
              onClose={() => navigateToRoom('lobby')}
              onBalance={(next) => {
                setUserCoins(next.coins);
                setUserPoints(next.points);
                setUserLevel(next.level);
              }}
            />
          </div>
        )}

        {/* ROOM 4: DEDICATED SECRET WORD ROOM */}
        {currentRoom === 'secret' && (
          <div className="relative mx-auto w-full max-w-4xl py-6 flex flex-col items-center">
            <button
              onClick={() => navigateToRoom('lobby')}
              className="self-start mb-6 inline-flex items-center gap-2 rounded-2xl border border-[#2AC3BB]/30 bg-[#072424]/80 px-4 py-2.5 text-xs font-black text-[#FCF6EE] hover:bg-[#007472] transition shadow-md cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>العودة لردهة الألعاب</span>
            </button>
            <SecretWordGame
              userId={userId}
              onClose={() => navigateToRoom('lobby')}
              onComplete={() => refreshBalances()}
            />
          </div>
        )}

        {/* ROOM 5: DEDICATED MEMORY MATCH ROOM */}
        {currentRoom === 'memory' && (
          <div className="relative mx-auto w-full max-w-4xl py-6 flex flex-col items-center">
            <button
              onClick={() => navigateToRoom('lobby')}
              className="self-start mb-6 inline-flex items-center gap-2 rounded-2xl border border-[#2AC3BB]/30 bg-[#072424]/80 px-4 py-2.5 text-xs font-black text-[#FCF6EE] hover:bg-[#007472] transition shadow-md cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>العودة لردهة الألعاب</span>
            </button>
            <CosmicMatchGame
              userId={userId}
              onClose={() => navigateToRoom('lobby')}
              onComplete={() => refreshBalances()}
            />
          </div>
        )}

        {/* ROOM 6: DEDICATED VIP LEADERBOARD & LEVELS ROOM */}
        {currentRoom === 'leaderboard' && (
          <div className="relative mx-auto w-full max-w-5xl py-6 space-y-8">
            <button
              onClick={() => navigateToRoom('lobby')}
              className="inline-flex items-center gap-2 rounded-2xl border border-[#2AC3BB]/30 bg-[#072424]/80 px-4 py-2.5 text-xs font-black text-[#FCF6EE] hover:bg-[#007472] transition shadow-md cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>العودة لردهة الألعاب</span>
            </button>

            {summary && (
              <div className="space-y-8">
                <LevelProgressRail
                  level={summary.level}
                  points={summary.points}
                  currentLevel={summary.currentLevel}
                  nextLevel={summary.nextLevel}
                  vipTier={summary.vipTier}
                  currentVip={summary.currentVip}
                  nextVip={summary.nextVip}
                />
                <VipLeaderboardPodium userId={userId} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
