/**
 * One colour per word, and never the same colour twice on one board.
 *
 * A found word is marked with a flat, solid stroke in its own colour, and the
 * same colour carries to its chip in the word list, so the two always read as
 * one thing. Two words on one board sharing a colour would say they are linked
 * when they are not, so the palette is long enough for the fullest stage (16
 * words) and each word takes the next colour by its place in the stage.
 *
 * The hues skip the site's teal band and the purple band the owner took out, so
 * a marked word never reads as the board's own light or as a site accent.
 */

export interface WordColor {
  /** The highlighter stroke over the letters. */
  stroke: string;
  /** The chip behind a found word in the list. */
  chip: string;
  /** The chip's border and text. */
  line: string;
}

/** Hues the palette uses, in degrees. Teal sits near 174 and is left out. */
const HUES = [352, 20, 38, 52, 78, 96, 118, 136, 152, 196, 212, 228, 244, 8, 44, 88, 128, 208];

function hsl(hue: number, saturation: number, lightness: number): string {
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function hslAlpha(hue: number, saturation: number, lightness: number, alpha: number): string {
  return `hsl(${hue} ${saturation}% ${lightness}% / ${alpha})`;
}

/** Built once: the same word gets the same colour on every device. */
export const WORD_COLORS: WordColor[] = HUES.map((hue) => ({
  stroke: hslAlpha(hue, 72, 46, 0.3),
  chip: hsl(hue, 74, 93),
  line: hsl(hue, 62, 34),
}));

/** The colour for the word at this place in the stage. */
export function colorForWord(index: number): WordColor {
  const safe = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0;
  return WORD_COLORS[safe % WORD_COLORS.length];
}
