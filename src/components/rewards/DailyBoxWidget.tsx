import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getDailyRewardBoxStatus } from '../../lib/db';
import { shouldScheduleDailyRewardBoxStatusRefresh } from '../../lib/dailyRewardBoxStatusRefresh';
import { QuizGiftBox, type QuizGiftBoxHandle } from './QuizGiftBox';
import { DailyBoxReveal, type DailyBoxAnchor } from './DailyBoxReveal';

/**
 * The daily box, floating over the app instead of sitting in the home feed.
 *
 * One small button in the bottom corner while a member is signed in: the box itself, breathing
 * while today's is unopened, dimmed with the countdown when it is not. Tapping it sends that same
 * box up to the middle of the screen, where it opens on its own backdrop. The claim, the cooldown
 * and the refusal are untouched; only the way the box arrives and opens changed.
 */

interface DailyBoxWidgetProps {
  userId: string | null;
  lang?: 'ar' | 'en';
  onBalanceChange?: () => void;
}

/** The smallest readable countdown: hours and minutes, or minutes and seconds. */
export const compactCountdown = (target: number, now: number = Date.now()): string => {
  const diff = Math.max(0, target - now);
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`;
};

export const DailyBoxWidget: React.FC<DailyBoxWidgetProps> = ({ userId, lang = 'ar', onBalanceChange }) => {
  const isAr = lang === 'ar';
  const [locked, setLocked] = useState(false);
  const [nextAt, setNextAt] = useState<number | null>(null);
  const [countdown, setCountdown] = useState('');
  const [anchor, setAnchor] = useState<DailyBoxAnchor | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const boxStageRef = useRef<HTMLSpanElement | null>(null);
  const giftRef = useRef<QuizGiftBoxHandle | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const readState = useCallback(() => {
    if (!userId) return;
    let cancelled = false;
    getDailyRewardBoxStatus()
      .then((status) => {
        if (cancelled) return;
        setLocked(Boolean(status.claimedToday));
        setNextAt(status.nextAvailableAt ? new Date(status.nextAvailableAt).getTime() : null);
      })
      .catch((error) => {
        // No guess. Whatever the box last knew stays on screen and the read is tried again: a
        // status that will not load must never flip a spent box to ready, which would open it
        // twice, nor a ready box to spent.
        console.warn('Daily box status unavailable:', error);
        if (!cancelled) setRetryAt(Date.now() + 60_000);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => readState(), [readState]);

  useEffect(() => {
    if (nextAt === null) return undefined;
    const tick = () => setCountdown(compactCountdown(nextAt));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [nextAt]);

  // The server returns now() for an unopened box, so scheduling at nextAt unconditionally
  // creates a 1.5s RPC loop while the box is ready. Only a claimed box has a future server
  // boundary that can change its answer; read once after that cooldown expires.
  useEffect(() => {
    if (!shouldScheduleDailyRewardBoxStatusRefresh(locked, nextAt)) return undefined;
    const timer = window.setTimeout(() => readState(), Math.max(0, nextAt - Date.now()) + 1500);
    return () => window.clearTimeout(timer);
  }, [locked, nextAt, readState]);

  // A failed read comes back on its own instead of leaving the box stuck on an old answer.
  useEffect(() => {
    if (retryAt === null) return undefined;
    const timer = window.setTimeout(() => {
      setRetryAt(null);
      readState();
    }, Math.max(1000, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt, readState]);

  /** Where the box is right now, so the reveal can start the flight from the corner it left. */
  const open = useCallback(() => {
    if (isBusy) return;
    setIsBusy(true);
    const image = boxStageRef.current?.getBoundingClientRect();
    const button = buttonRef.current?.getBoundingClientRect();
    if (image && image.width > 0) {
      setAnchor({ cx: image.left + image.width / 2, cy: image.top + image.height / 2, width: image.width });
    } else if (button && button.width > 0) {
      setAnchor({
        cx: button.left + button.width / 2,
        cy: button.top + button.height / 2,
        width: button.width * 1.5,
      });
    } else {
      setAnchor({ cx: window.innerWidth - 48, cy: window.innerHeight - 56, width: 96 });
    }
  }, [isBusy]);

  const close = useCallback(() => {
    setAnchor(null);
    setIsBusy(false);
    readState();
  }, [readState]);

  /** A spent box answers the tap itself: a quarter turn in place, and no reveal. */
  const handleTap = useCallback(() => {
    if (locked) {
      giftRef.current?.turn(90);
      return;
    }
    open();
  }, [locked, open]);

  /** The claim landed while the reveal was up: the balance and the box's state both moved. */
  const handleClaimed = useCallback(() => {
    onBalanceChange?.();
    readState();
  }, [onBalanceChange, readState]);

  if (!userId) return null;

  const label = locked
    ? isAr
      ? `صندوق الجوائز اليومي، يفتح بعد ${countdown || 'قليل'}`
      : `Daily reward box, opens in ${countdown || 'a moment'}`
    : isAr
      ? 'افتح صندوق الجوائز اليومي'
      : 'Open the daily reward box';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleTap}
        data-testid="daily-box-widget"
        data-state={locked ? 'locked' : 'ready'}
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        aria-label={label}
        title={label}
        style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)' }}
        className="fixed right-2 z-40 grid h-16 w-16 place-items-center rounded-full bg-transparent text-slate-400 transition-transform active:scale-95"
      >
        {!locked && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-11 w-11 rounded-full bg-[#2AC3BB]/40 blur-xl motion-safe:animate-[boxHalo_3.4s_ease-in-out_infinite]"
          />
        )}
        {/* The box itself, not a picture of it: the same three.js object the reveal opens, drawn
            small and always on screen. The still is only the first paint, before the scene chunk
            arrives, and it is a render of this same model, so the handover is invisible. */}
        <span
          ref={boxStageRef}
          className={`pointer-events-none relative block h-[150%] w-[150%] transition-[filter,opacity] duration-300 ${
            locked ? 'opacity-45 saturate-50' : 'drop-shadow-[0_10px_18px_rgba(0,0,0,0.45)]'
          }`}
        >
          <QuizGiftBox
            ref={giftRef}
            open={false}
            compact
            openOnClick={false}
            label={label}
            still={<img src="/box/daily-box.webp" alt="" draggable={false} className="h-full w-full object-contain" />}
          />
        </span>
        {locked && (
          <span
            data-testid="daily-box-widget-countdown"
            className="absolute end-0 top-0 rounded-full border border-white/10 bg-[#031717]/95 px-1.5 py-0.5 font-mono text-[9px] font-black leading-none text-[#FBDFC7]"
          >
            {countdown || '—'}
          </span>
        )}
      </button>

      {anchor && (
        <DailyBoxReveal
          anchor={anchor}
          locked={locked}
          nextAt={nextAt}
          lang={lang}
          onClose={close}
          onClaimed={handleClaimed}
        />
      )}
    </>
  );
};

export default DailyBoxWidget;
