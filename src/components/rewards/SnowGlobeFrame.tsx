import * as React from 'react';
import SnowGlobe from '../reactbits/SnowGlobe';
import { canRenderSnowGlobe } from '../../lib/snowGlobeFrame';

const DRAG_THRESHOLD = 6;

type SnowGlobeFrameProps = {
  photoUrl?: string | null;
  /** 'profile' fills the avatar slot; 'tile' is the smaller square in the store and the picker. */
  variant?: 'profile' | 'tile';
  theme?: 'dark' | 'light';
  className?: string;
  label?: string;
  /** Shown instead of a photo, the way the avatar circle shows a name's first letter. */
  initial?: string;
  /**
   * How much of the box the glass fills. The globe moves inside its own box when it is
   * grabbed, and the box clips at its edge, so this stays below 1: a globe that fills the
   * box has nowhere to go before it is cut off.
   */
  size?: number;
};

/**
 * The Snow Globe frame around a member's own photo.
 *
 * The globe is the React Bits component as published: the photo goes in as its
 * `image` and the glass refracts it. Its own interaction is grab-and-shake, so the
 * member can take the globe and shake the snow; the photo is drawn inside the
 * shader, it is not a separate layer that slides around under the glass.
 */
export function SnowGlobeFrame({
  photoUrl,
  variant = 'profile',
  theme = 'dark',
  className = '',
  label,
  initial,
  size,
}: SnowGlobeFrameProps) {
  const webgl = React.useMemo(canRenderSnowGlobe, []);
  const moved = React.useRef(false);
  const origin = React.useRef<{ x: number; y: number } | null>(null);
  const photo = String(photoUrl || '').trim();

  // A shake is a drag on the glass, and the avatar behind this frame opens the VIP
  // card on a tap. So a drag swallows the click it ends with, and a plain tap still
  // reaches the avatar the way it does with every other frame.
  const trackPointer = (event: React.PointerEvent) => {
    if (event.type === 'pointerdown') {
      origin.current = { x: event.clientX, y: event.clientY };
      moved.current = false;
      return;
    }
    if (!origin.current) return;
    if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > DRAG_THRESHOLD) {
      moved.current = true;
    }
  };
  const swallowDragClick = (event: React.MouseEvent) => {
    if (!moved.current) return;
    moved.current = false;
    event.stopPropagation();
    event.preventDefault();
  };

  if (!webgl || !photo) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <div className="h-[86%] w-[86%] overflow-hidden rounded-full border-4 border-white bg-slate-100 shadow-xl dark:border-[#031717] dark:bg-[#072424]">
          {photo ? (
            <img src={photo} alt={label || ''} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#007472]/15 text-2xl font-black text-[#007472] dark:text-[#2AC3BB]">
              {initial || 'U'}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative ${className}`}
      onPointerDown={trackPointer}
      onPointerMove={trackPointer}
      onClick={swallowDragClick}
    >
      <SnowGlobe
        image={photo}
        theme={theme}
        size={size ?? (variant === 'profile' ? 0.55 : 0.6)}
        snowCount={variant === 'profile' ? 9000 : 3500}
        intro={variant === 'profile'}
        className="h-full w-full"
      />
    </div>
  );
}

export default SnowGlobeFrame;
