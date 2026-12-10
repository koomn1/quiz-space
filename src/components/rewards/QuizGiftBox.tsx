import React, { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { loadChunkWithRecovery } from '../../lib/lazyChunk';

/**
 * The site's gift box: React Bits' Gift Box (Advent Calendar 2026, day 1) painted in the Quiz Space
 * palette. The component and its scene live untouched in components/reactbits/GiftBox.
 *
 * three.js is only imported by a box that is still closed. A room opened on a day that was already
 * claimed never downloads it: the caller passes startOpen and its content is simply shown.
 *
 * If WebGL is refused or the chunk will not load, the caller's own still (the drawn chest) stays on
 * screen instead of an empty stage, and once the box is meant to be open the content is shown
 * directly, so the room never goes blank and never loses the reward.
 */

/** Body is the site's primary teal, ribbon the coral accent. Sheen, rim light and glow are derived
 *  from these two inside the component, so the scene itself is not edited. */
export const GIFT_BOX_PALETTE = { box: '#007472', ribbon: '#EE8361' } as const;

/** Long edge the box is drawn at, in px: the size the drawn chest used to take in this room. */
export const GIFT_BOX_SIZE = 224;

export interface QuizGiftBoxHandle {
  open: () => void;
  reset: () => void;
}

export interface QuizGiftBoxProps {
  /** Flip to true to play the opening. The box only opens once. */
  open: boolean;
  /** Already claimed before the room mounted: show the content, do not download three.js to animate. */
  startOpen?: boolean;
  /** Shown while three.js downloads, and kept for as long as the box cannot run. */
  still: ReactNode;
  /** Accessible name for the clickable box. */
  label: string;
  /** The opening finished and the content is on screen. */
  onReveal?: () => void;
  children?: ReactNode;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}

export function QuizGiftBox({
  open,
  startOpen = false,
  still,
  label,
  onReveal,
  children,
}: QuizGiftBoxProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [Box, setBox] = useState<any>(null);
  const [unavailable, setUnavailable] = useState(false);
  const boxRef = useRef<QuizGiftBoxHandle | null>(null);
  const reveal = useRef(onReveal);
  reveal.current = onReveal;

  useEffect(() => {
    if (startOpen) return undefined;
    if (!hasWebGL()) {
      setUnavailable(true);
      return undefined;
    }
    let alive = true;
    loadChunkWithRecovery(() => import('../reactbits/GiftBox/GiftBox'), 'gift-box')
      .then((module) => {
        if (!alive) return;
        const component = (module as any).default;
        if (!component) throw new Error('CHUNK_LOAD_EMPTY_MODULE:gift-box');
        setBox(() => component);
      })
      .catch(() => {
        if (alive) setUnavailable(true);
      });
    return () => {
      alive = false;
    };
  }, [startOpen]);

  useEffect(() => {
    if (open) boxRef.current?.open();
  }, [open, Box]);

  // Nothing to animate, so the reveal has to be reported here for the room to celebrate.
  useEffect(() => {
    if (unavailable && open) reveal.current?.();
  }, [unavailable, open]);

  if (startOpen) return <>{children ?? still}</>;
  if (unavailable) return <>{open ? children : still}</>;
  if (!Box) return <>{still}</>;
  return (
    <Box
      ref={boxRef}
      theme="dark"
      size={GIFT_BOX_SIZE}
      boxColor={GIFT_BOX_PALETTE.box}
      ribbonColor={GIFT_BOX_PALETTE.ribbon}
      label={label}
      onReveal={() => reveal.current?.()}
      className="h-full w-full"
    >
      {children}
    </Box>
  );
}

export default QuizGiftBox;
