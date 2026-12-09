import type { CSSProperties } from 'react';

/**
 * Backdrop for the arcade surfaces.
 *
 * The gradient is the instant-paint layer: it is already on screen before the
 * art file has loaded, so a game never flashes an empty panel. The designed art
 * sits on top of it, and a scrim keeps the header and the chip rows legible over
 * whatever the art is doing. Changing art is a data change: edit the row in
 * gameLevels.ts, nothing here moves.
 */
export const backdropStyle = (art: string | null, gradient: string): CSSProperties => ({
  backgroundColor: '#061d1d',
  backgroundImage: art
    ? `linear-gradient(to bottom, rgba(6,29,29,0.94) 0%, rgba(6,29,29,0.62) 20%, rgba(6,29,29,0.14) 40%, rgba(6,29,29,0.14) 60%, rgba(6,29,29,0.84) 90%, rgba(6,29,29,0.95) 100%), ${gradient}, url("${art}")`
    : gradient,
  backgroundSize: 'cover, cover, cover',
  backgroundPosition: 'center, center, center',
  backgroundRepeat: 'no-repeat',
});
