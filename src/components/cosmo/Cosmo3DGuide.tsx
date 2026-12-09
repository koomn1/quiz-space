import React, { useRef, useState } from 'react';
import { X, ArrowLeft } from 'lucide-react';
import gsap from 'gsap';
import { RobotModel } from '../guide/RobotModel';
import { useGuideOverlayOpen } from '../guide/guideBus';

interface Cosmo3DGuideProps {
  onNavigateToTarget: (targetRoom: 'chest' | 'spin' | 'secret' | 'memory' | 'leaderboard') => void;
  targetRoom?: 'chest' | 'spin' | 'secret' | 'memory' | 'leaderboard';
  suggestedActionTitleAr?: string;
  suggestedActionTitleEn?: string;
  isDailyClaimed?: boolean;
}

export const Cosmo3DGuide: React.FC<Cosmo3DGuideProps> = ({
  onNavigateToTarget,
  targetRoom = 'chest',
  suggestedActionTitleAr = 'افتح صندوق المفاجآت اليومي',
  suggestedActionTitleEn = 'Open Daily Mystery Chest',
  isDailyClaimed = false,
}) => {
  const guideOpen = useGuideOverlayOpen();
  const [isVisible, setIsVisible] = useState(true);
  const [isCelebrating, setIsCelebrating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-adapt prompt based on state
  const target = isDailyClaimed ? 'secret' : targetRoom;
  const actionText = isDailyClaimed ? 'العب مصفوفة الكلمات الذكية' : suggestedActionTitleAr;

  const handleActionClick = () => {
    setIsCelebrating(true);
    // GSAP celebration bounce
    if (containerRef.current) {
      gsap.to(containerRef.current, {
        scale: 1.05,
        duration: 0.3,
        yoyo: true,
        repeat: 1,
        onComplete: () => {
          onNavigateToTarget(target);
        },
      });
    } else {
      onNavigateToTarget(target);
    }
  };

  const handleDismiss = () => {
    if (containerRef.current) {
      gsap.to(containerRef.current, {
        scale: 0.8,
        opacity: 0,
        duration: 0.4,
        ease: 'power2.in',
        onComplete: () => setIsVisible(false),
      });
    } else {
      setIsVisible(false);
    }
  };

  // The tab guide is the same robot: while it is talking, this card steps aside so there is one guide on screen.
  if (!isVisible || guideOpen) return null;

  return (
    <div
      ref={containerRef}
      className="relative z-20 flex flex-col sm:flex-row items-center gap-4 rounded-3xl border border-[#2AC3BB]/40 bg-gradient-to-r from-[#031717]/95 via-[#072424]/95 to-[#007472]/80 p-4 sm:p-5 shadow-2xl backdrop-blur-xl transition-all"
    >
      {/* 3D Canvas Container */}
      <div className="relative h-28 w-28 sm:h-32 sm:w-32 shrink-0 overflow-visible cursor-grab active:cursor-grabbing">
        <RobotModel
          pose={isCelebrating ? 'dance' : 'wave'}
          className="h-full w-full"
          fallback={<span className="text-5xl" aria-hidden="true">🤖</span>}
        />
        <div className="absolute -bottom-1 inset-x-0 mx-auto w-14 h-2 rounded-full bg-black/40 blur-xs" />
      </div>

      {/* Guide Speech & Action Message */}
      <div className="flex-1 text-center sm:text-start space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#2AC3BB]/20 px-2.5 py-0.5 text-xs font-black text-[#2AC3BB]">
            <span className="h-2 w-2 rounded-full bg-[#2AC3BB] animate-ping" />
            <span>مرشد الألعاب</span>
          </div>
          <button
            onClick={handleDismiss}
            className="rounded-full p-1 text-slate-400 hover:text-white hover:bg-white/10 transition"
            title="إخفاء مؤقت"
            aria-label="Dismiss guide"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm font-bold leading-snug text-[#FCF6EE]">
          {isDailyClaimed
            ? 'أحسنت يا بطل! فتحت هدية اليوم، يلا نلعب مصفوفة الكلمات ونجمع نقاط أكثر؟'
            : 'فيه حاجة جديدة النهاردة، نروح نشوفها مع بعض؟'}
        </p>

        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
          <button
            onClick={handleActionClick}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#2AC3BB] to-[#007472] px-4 py-2 text-xs font-black text-[#031717] shadow-lg shadow-[#2AC3BB]/25 transition hover:brightness-110 active:scale-95 cursor-pointer"
          >
            <span>{actionText}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            onClick={handleDismiss}
            className="rounded-xl px-3 py-2 text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
};
