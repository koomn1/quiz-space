import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import {
  EMPTY_GUIDE_STATE,
  decideGuide,
  markGuideShown,
  readGuideState,
  writeGuideState,
  type GuideMode,
  type GuideState,
} from '../../lib/appGuide';
import { RobotModel, type RobotPose } from './RobotModel';
import { setGuideOverlayOpen } from './guideBus';

interface RobotGuideProps {
  tab: string;
  userId: string | null | undefined;
  lang: 'ar' | 'en';
  /** True while something else owns the screen (the first-login tour, a quiz in progress). */
  suppressed?: boolean;
}

const SHOW_DELAY_MS = 900;

export const RobotGuide: React.FC<RobotGuideProps> = ({ tab, userId, lang, suppressed = false }) => {
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<GuideMode | null>(null);
  const [shownTab, setShownTab] = useState(tab);
  const [index, setIndex] = useState(0);
  const stateRef = useRef<GuideState>(EMPTY_GUIDE_STATE);

  // Decide when the tab changes. Nothing is recorded until the card is actually shown.
  useEffect(() => {
    setMode(null);
    setIndex(0);
    if (suppressed) return;
    const timer = window.setTimeout(() => {
      stateRef.current = readGuideState(window.localStorage, userId);
      const next = decideGuide(tab, stateRef.current);
      if (!next) return;
      setShownTab(tab);
      setMode(next);
      // Recorded on show, so a reload mid-card never repeats it.
      stateRef.current = markGuideShown(tab, next, stateRef.current);
      writeGuideState(window.localStorage, userId, stateRef.current);
    }, SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [tab, userId, suppressed]);

  useEffect(() => {
    setGuideOverlayOpen(Boolean(mode));
    return () => setGuideOverlayOpen(false);
  }, [mode]);

  const close = useCallback(() => setMode(null), []);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, close]);

  const cards = useMemo(() => {
    if (!mode) return [];
    if (mode.kind === 'intro') return mode.steps;
    return mode.updates;
  }, [mode]);

  if (!mode || cards.length === 0) return null;

  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;
  const heading = mode.kind === 'update' ? (isAr ? 'جديد في الصفحة دي' : 'New on this page') : null;
  const pose: RobotPose = mode.kind === 'update' ? (index === 0 ? 'dance' : 'yes') : index === 0 ? 'wave' : last ? 'thumbs' : 'yes';
  const Next = isAr ? ArrowLeft : ArrowRight;
  const Prev = isAr ? ArrowRight : ArrowLeft;
  void shownTab;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={isAr ? 'مرشد التطبيق' : 'App guide'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-[70] mx-auto flex max-w-xl items-end gap-3 rounded-3xl border border-[#2AC3BB]/40 bg-[#031717]/95 p-3 shadow-2xl backdrop-blur-xl sm:bottom-6 sm:inset-x-auto sm:end-6 sm:mx-0 sm:w-[26rem]"
    >
      <RobotModel pose={pose} className="h-32 w-28 shrink-0 sm:h-36 sm:w-32" fallback={<span className="text-4xl" aria-hidden="true">🤖</span>} />
      <div className="min-w-0 flex-1 space-y-2 pb-1">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            {heading && <div className="text-[11px] font-black text-[#EE8361]">{heading}</div>}
            <h3 className="text-sm font-black leading-snug text-[#FCF6EE]">{isAr ? card.title.ar : card.title.en}</h3>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-[13px] font-semibold leading-relaxed text-slate-200">{isAr ? card.body.ar : card.body.en}</p>
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1" aria-hidden="true">
            {cards.length > 1 && cards.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-4 bg-[#2AC3BB]' : 'w-1.5 bg-white/25'}`} />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {index > 0 && (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                aria-label={isAr ? 'السابق' : 'Back'}
                className="rounded-xl p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Prev className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? close() : setIndex((i) => i + 1))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-black text-white shadow-lg transition hover:bg-orange-500 active:scale-95"
            >
              <span>{last ? (isAr ? 'فهمت' : 'Got it') : isAr ? 'التالي' : 'Next'}</span>
              {!last && <Next className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RobotGuide;
