/**
 * The Snow Globe profile frame (React Bits advent calendar, day 8).
 *
 * The frame is a normal reward-catalog item, so the catalog row is the only thing
 * that decides whether anyone can see it: `reward_store_items.is_active` for
 * `frame_snow_globe`.
 *
 * It is seeded inactive (supabase/migrations/20261210220000_snow_globe_frame.sql).
 * While that row is inactive the store query never returns it, the frame picker only
 * shows frames the member owns, and the database itself refuses to sell it
 * (`purchase_reward_item`) or equip it (`activate_reward_frame`), both of which read
 * `is_active`. Turning that row on in لوحة الإدارة → كتالوج المكافآت is the reveal:
 * no deploy, no code change.
 */
export const SNOW_GLOBE_FRAME_ID = 'frame_snow_globe';

/** True only for the Snow Globe frame; every other frame keeps the image overlay. */
export function isSnowGlobeFrame(id: string | null | undefined): boolean {
  return String(id ?? '').trim().toLowerCase() === SNOW_GLOBE_FRAME_ID;
}

let webgl2: boolean | null = null;

/**
 * Whether this browser can draw the globe at all. The component removes its canvas
 * and renders nothing when WebGL2 is missing, so callers show the plain photo instead
 * of an empty square. The probe is cached: one canvas per page, not one per render.
 */
export function canRenderSnowGlobe(): boolean {
  if (webgl2 !== null) return webgl2;
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    webgl2 = Boolean(probe.getContext('webgl2'));
  } catch {
    webgl2 = false;
  }
  return webgl2;
}
