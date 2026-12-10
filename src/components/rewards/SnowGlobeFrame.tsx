import * as React from 'react';
import SnowGlobe from '../reactbits/SnowGlobe';
import { canRenderSnowGlobe, normalizeFramePan } from '../../lib/snowGlobeFrame';

const DRAG_THRESHOLD = 5;
/** How far the photo can travel, in image units. Past this the glass would show its own edge. */
const PAN_LIMIT = 0.12;
/** Crops the photo tighter than the published default, which framed a whole scene. */
const DEFAULT_ZOOM = 1.6;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const readStoredPan = (key?: string) => {
  if (!key || typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw) as { x?: number; y?: number };
    return {
      x: clamp(Number(parsed.x) || 0, -PAN_LIMIT, PAN_LIMIT),
      y: clamp(Number(parsed.y) || 0, -PAN_LIMIT, PAN_LIMIT),
    };
  } catch {
    return { x: 0, y: 0 };
  }
};

type SnowGlobeFrameProps = {
  photoUrl?: string | null;
  /** 'profile' fills the avatar slot; 'tile' is the smaller square in the store and the picker. */
  variant?: 'profile' | 'tile';
  theme?: 'dark' | 'light';
  className?: string;
  label?: string;
  /** Shown instead of a photo, the way the avatar circle shows a name's first letter. */
  initial?: string;
  /** How much of the box the glass fills. The globe stays put here, so this can be close to 1. */
  size?: number;
  /** Magnification of the photo inside the glass. */
  zoom?: number;
  /** Where to remember this member's pan locally, so a drag does not wait on a round trip. */
  storageKey?: string;
  /** The placement every viewer sees, read from the member's row. */
  initialPan?: { x?: number; y?: number } | null;
  /** Called when a drag ends, so the member's row can carry the placement to everyone else. */
  onPanCommit?: (pan: { x: number; y: number }) => void;
};

/**
 * The Snow Globe frame around a member's own photo.
 *
 * Two gestures, split by what the hand does:
 *   - drag inside the glass pans the photo, the way a photo is positioned inside a frame.
 *     The pan is clamped, so the glass never shows its own edge behind the photo.
 *   - a tap without a drag shakes the globe, which is the component's own snow physics.
 *
 * The component's built-in drag would move the whole globe with the finger, which on a
 * 112px avatar slot slides it half out of the glass, so the wrapper takes the pointer in
 * the capture phase and drives the shader's image transform instead.
 */
export function SnowGlobeFrame({
  photoUrl,
  variant = 'profile',
  theme = 'dark',
  className = '',
  label,
  initial,
  size = variant === 'profile' ? 0.9 : 0.86,
  zoom = DEFAULT_ZOOM,
  storageKey,
  initialPan,
  onPanCommit,
}: SnowGlobeFrameProps) {
  const webgl = React.useMemo(canRenderSnowGlobe, []);
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [boxPx, setBoxPx] = React.useState(0);
  const [pan, setPan] = React.useState(() => {
    if (initialPan) return normalizeFramePan(initialPan);
    return readStoredPan(storageKey);
  });
  const drag = React.useRef<{ id: number; x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const photo = String(photoUrl || '').trim();

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return undefined;
    const measure = (width: number, height: number) => setBoxPx(Math.round(Math.min(width, height)));
    measure(host.clientWidth, host.clientHeight);
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) measure(rect.width, rect.height);
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(pan));
    } catch {
      // A private window without storage still pans for this visit.
    }
  }, [pan, storageKey]);

  const px = boxPx || (variant === 'profile' ? 112 : 144);
  const radiusPx = Math.max(1, (px * size) / 2);
  // One unit of image travel per unit of glass the finger crossed, so the photo keeps up
  // with the hand instead of racing it.
  const uvPerPx = 1.25 / zoom / (2 * radiusPx);
  // The snow is an accent at avatar size and a scene at store size, so it follows the box.
  const snowCount = Math.round(clamp(px * px * 0.055, 420, 4200));
  const flakeSize = clamp(px / 280, 0.34, 0.9);
  const flakeAlpha = clamp(px / 300, 0.34, 0.8);

  const shakeGlobe = () => {
    const host = hostRef.current?.firstElementChild as (HTMLElement & { __shake?: (strength?: number) => void }) | null;
    host?.__shake?.(1.1);
  };

  const startDrag = (event: React.PointerEvent) => {
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ox: pan.x, oy: pan.y, moved: false };
  };
  const moveDrag = (event: React.PointerEvent) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    current.moved = true;
    setPan({
      x: clamp(current.ox + dx * uvPerPx, -PAN_LIMIT, PAN_LIMIT),
      y: clamp(current.oy + dy * uvPerPx, -PAN_LIMIT, PAN_LIMIT),
    });
  };
  const endDrag = (event: React.PointerEvent) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) {
      shakeGlobe();
      return;
    }
    setPan((latest) => {
      onPanCommit?.(latest);
      return latest;
    });
  };
  // A drag ends with a click the avatar behind it would read as a tap on the VIP card.
  const swallowDragClick = (event: React.MouseEvent) => {
    if (!drag.current?.moved) return;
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
      ref={hostRef}
      className={`relative touch-none ${className}`}
      onPointerDownCapture={(event) => { event.stopPropagation(); startDrag(event); }}
      onPointerMoveCapture={(event) => { event.stopPropagation(); moveDrag(event); }}
      onPointerUpCapture={(event) => { event.stopPropagation(); endDrag(event); }}
      onPointerCancelCapture={(event) => { event.stopPropagation(); endDrag(event); }}
      onClick={swallowDragClick}
    >
      <SnowGlobe
        image={photo}
        theme={theme}
        size={size}
        imageZoom={zoom}
        imageOffset={pan}
        snowCount={snowCount}
        flakeSize={flakeSize}
        flakeAlpha={flakeAlpha}
        intro={variant === 'profile'}
        className="h-full w-full"
      />
    </div>
  );
}

export default SnowGlobeFrame;
