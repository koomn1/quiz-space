import type { WordTheme } from './secretWordColors';

/**
 * The surfaces «كلمة السر» is drawn on, one set per theme.
 *
 * The light set is paper: a pale page, white cards, a soft board. The dark set is
 * the arcade's own dark family, so the game sits in the room instead of being a
 * cream island in it: the page takes the arcade's canvas, the cards its surface,
 * and the board a sheet lifted one step above them with a hairline edge and a
 * soft shadow, so it reads as paper lying in the dark rather than as a hole.
 *
 * Everything the game paints comes from here, including the password slots, the
 * tray and the clue, so the stage list and the victory panel cannot drift away
 * from the board they sit next to.
 */
export interface SurfaceTokens {
  /** The page behind the game. */
  canvas: string;
  /** The cards on it. */
  card: string;
  /** A card's edge. */
  border: string;
  /** The hairline between rows inside a card. */
  hairline: string;
  /** The board's own edge. */
  edge: string;
  /** Body text. */
  text: string;
  /** Secondary text. */
  muted: string;
  /** The quietest text, still readable. */
  faint: string;
  /** The board sheet. */
  sheet: string;
  /** The board's hairline edge, one step lighter than the sheet. */
  sheetEdge: string;
  /** The line between two board cells. */
  cellLine: string;
  /** The board's shadow, which is what lifts it off the page. */
  sheetShadow: string;
  /** The stage's accent, as text. */
  accent: string;
  /** The stage's accent, as a wash behind it. */
  accentWash: string;
  /** A password cell that no word uses. */
  spareBg: string;
  spareText: string;
  slotEmptyBg: string;
  slotEmptyBorder: string;
  slotEmptyText: string;
  slotFilledBg: string;
  slotFilledBorder: string;
  slotFilledText: string;
  slotWrongBg: string;
  slotWrongBorder: string;
  slotWrongText: string;
  trayBg: string;
  trayBorder: string;
  trayText: string;
  /** A word's chip before it is found. */
  chipNeutral: string;
  /** The bar behind the level's progress. */
  track: string;
  star: string;
  coin: string;
  /** Text drawn on the stage accent. */
  onAccent: string;
  toastBg: string;
  toastText: string;
  /** The victory panel, which covers the board. */
  overlay: string;
}

export const SURFACES: Record<WordTheme, SurfaceTokens> = {
  light: {
    canvas: '#F3F6F4',
    card: '#FFFFFF',
    border: '#DCE5DF',
    hairline: '#E4EAE6',
    edge: '#C5D3CA',
    text: '#14241D',
    muted: '#52665C',
    faint: '#5F7268',
    sheet: '#FBFAF6',
    sheetEdge: '#C5D3CA',
    cellLine: '#E4EAE6',
    sheetShadow: '0 1px 2px rgba(20, 36, 29, 0.06)',
    accent: '#0D5C46',
    accentWash: '#E6F4EF',
    spareBg: '#FEF3C7',
    spareText: '#92400E',
    slotEmptyBg: '#FBFAF6',
    slotEmptyBorder: '#C5D3CA',
    slotEmptyText: '#6F7F76',
    slotFilledBg: '#E6F4EF',
    slotFilledBorder: '#0D5C46',
    slotFilledText: '#0D5C46',
    slotWrongBg: '#FEE2E2',
    slotWrongBorder: '#DC2626',
    slotWrongText: '#B91C1C',
    trayBg: '#FFFFFF',
    trayBorder: '#C5D3CA',
    trayText: '#14241D',
    chipNeutral: '#FBFAF6',
    track: '#E3EAE5',
    star: '#C2620A',
    coin: '#B45309',
    onAccent: '#FFFFFF',
    toastBg: '#14241D',
    toastText: '#FFFFFF',
    overlay: 'rgba(243, 246, 244, 0.97)',
  },
  dark: {
    canvas: '#031717',
    card: '#072424',
    border: '#17423D',
    hairline: '#10312E',
    edge: '#2A5551',
    text: '#FCF6EE',
    muted: '#A9C6C4',
    faint: '#8BAEAD',
    sheet: '#0C3232',
    sheetEdge: '#2A5B56',
    cellLine: '#16403C',
    sheetShadow: '0 14px 30px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
    accent: '#2AC3BB',
    accentWash: '#123C39',
    spareBg: '#3A2E0C',
    spareText: '#F3D18A',
    slotEmptyBg: '#0A2A29',
    slotEmptyBorder: '#2A5551',
    slotEmptyText: '#7FA3A2',
    slotFilledBg: '#103F3A',
    slotFilledBorder: '#2AC3BB',
    slotFilledText: '#A9F0E9',
    slotWrongBg: '#3A1616',
    slotWrongBorder: '#F87171',
    slotWrongText: '#FCA5A5',
    trayBg: '#0E3838',
    trayBorder: '#2A5551',
    trayText: '#FCF6EE',
    chipNeutral: '#0E3838',
    track: '#123331',
    star: '#F5B942',
    coin: '#F0B37E',
    onAccent: '#031717',
    toastBg: '#FCF6EE',
    toastText: '#031717',
    overlay: 'rgba(3, 23, 23, 0.96)',
  },
};

/** The tokens as CSS custom properties, for the game's own class names to read. */
export function surfaceVars(theme: WordTheme): Record<string, string> {
  const tokens = SURFACES[theme] ?? SURFACES.light;
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    vars[`--sw-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] = value;
  }
  return vars;
}
