import type { CSSProperties } from 'react';

/**
 * Backdrop for the arcade surfaces.
 *
 * CSS paints the first background-image on top, so the order matters: the scrim
 * goes first, the designed art sits under it, and the gradient is last, as the
 * instant-paint layer that is already on screen before the art file arrives.
 * The scrim is deliberately light: these art files carry their detail along the
 * top and bottom edges, so a heavy edge scrim would black out the only part of
 * the art worth seeing. The cards and bars carry their own background, which is
 * what keeps the text readable.
 *
 * Changing art is a data change: edit the row in gameLevels.ts.
 */
export const backdropStyle = (art: string | null, gradient: string): CSSProperties => {
  const scrim =
    'linear-gradient(to bottom, rgba(6,29,29,0.82) 0%, rgba(6,29,29,0.70) 10%, rgba(6,29,29,0.30) 20%, rgba(6,29,29,0.14) 34%, rgba(6,29,29,0.16) 62%, rgba(6,29,29,0.34) 78%, rgba(6,29,29,0.62) 90%, rgba(6,29,29,0.78) 100%)';
  return {
    backgroundColor: '#061d1d',
    backgroundImage: art ? `${scrim}, url("${art}"), ${gradient}` : gradient,
    backgroundSize: 'cover, cover, cover',
    backgroundPosition: 'center, center, center',
    backgroundRepeat: 'no-repeat, no-repeat, no-repeat',
  };
};
