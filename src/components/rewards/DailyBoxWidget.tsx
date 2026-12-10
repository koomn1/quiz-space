import React, { useCallback, useEffect, useState } from 'react';
import { Gift, X } from 'lucide-react';
import { getDailyRewardBoxStatus } from '../../lib/db';
import { DailyRewardBoxCard } from './DailyRewardBoxCard';

/**
 * The daily box, floating over the app instead of sitting in the home feed.
 *
 * One small button in the bottom corner while a member is signed in: ready with a
 * slow glow when today's box is open, dimmed with the countdown when it is not.
 * Tapping it opens the box experience itself, which is the same card the home page
 * used to carry, so the claim, the cooldown, the draw and the refusal are untouched.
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
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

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
        // A status that will not load leaves the box tappable: the card behind it
        // refuses with its own message rather than the widget hiding the box.
        console.warn('Daily box status unavailable:', error);
        if (!cancelled) setLocked(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => readState(), [readState]);

  // Re-read after the panel closes, so a claim flips the widget to its locked state.
  const close = useCallback(() => {
    setIsOpen(false);
    readState();
  }, [readState]);

  useEffect(() => {
    if (nextAt === null) return;
    const tick = () => setCountdown(compactCountdown(nextAt));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [nextAt]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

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
        type="button"
        onClick={() => setIsOpen(true)}
        data-testid="daily-box-widget"
        data-state={locked ? 'locked' : 'ready'}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={label}
        title={label}
        style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
        className={`fixed right-4 z-40 grid h-15 w-15 place-items-center rounded-full border-2 shadow-[0_14px_30px_-12px_rgba(3,23,23,0.75)] transition-transform active:scale-95 ${
          locked
            ? 'border-white/15 bg-[#031717]/85 text-slate-400'
            : 'border-[#2AC3BB] bg-[#031717] text-[#2AC3BB] motion-safe:animate-[boxGlow_3.2s_ease-in-out_infinite]'
        }`}
      >
        <span className="grid place-items-center gap-0.5">
          <Gift className={`h-5 w-5 ${locked ? 'opacity-70' : ''}`} aria-hidden="true" />
          {locked && (
            <span data-testid="daily-box-widget-countdown" className="font-mono text-[9px] font-black leading-none text-[#FBDFC7]">
              {countdown || '—'}
            </span>
          )}
        </span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={isAr ? 'صندوق الجوائز اليومي' : 'Daily reward box'}
          data-testid="daily-box-panel"
        >
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} aria-hidden="true" />
          <div className="relative w-full max-w-md px-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)]">
            <button
              type="button"
              onClick={close}
              data-testid="daily-box-panel-close"
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="absolute -top-1 end-5 z-10 grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-[#031717] text-[#FCF6EE]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="[&>section]:mb-0 [&>section]:max-w-full">
              <DailyRewardBoxCard userId={userId} lang={lang} onBalanceChange={onBalanceChange} />
            </div>
            <button
              type="button"
              onClick={close}
              className="mt-2 w-full rounded-2xl border border-white/15 bg-[#031717]/90 py-2.5 text-xs font-black text-[#FCF6EE]"
            >
              {isAr ? 'إغلاق' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default DailyBoxWidget;
