import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FRAME_PAN_LIMIT, normalizeFramePan } from './snowGlobeFrame';

const root = join(__dirname, '..', '..');
const read = (relative: string) => readFileSync(join(root, relative), 'utf8');

describe('the frame photo placement lives on the member row', () => {
  it('adds one column to users in the same migration that creates the frame', () => {
    const sql = read('supabase/migrations/20261210220000_snow_globe_frame.sql');
    expect(sql).toContain("INSERT INTO public.reward_store_items");
    expect(sql).toContain('frame_snow_globe');
    expect(sql).toMatch(/ALTER TABLE public\.users\s+ADD COLUMN IF NOT EXISTS frame_photo_pan JSONB/);
  });

  it('writes that column when a drag ends and reads it for every viewer', () => {
    const db = read('src/lib/db.ts');
    const saver = db.slice(db.indexOf('export async function saveFramePhotoPan'));
    expect(saver.slice(0, 900)).toContain('frame_photo_pan');
    expect(db).toContain('frame_photo_pan, is_admin');
    expect(db).toContain('framePhotoPan:');
  });

  it('hands the stored placement to the frame and commits drags back to the row', () => {
    const profile = read('src/pages/UserProfile.tsx');
    expect(profile).toContain('initialPan={profileData?.framePhotoPan}');
    expect(profile).toContain('onPanCommit');
    expect(profile).toContain('saveFramePhotoPan');
  });

  it('commits only after a real drag, not on a shake', () => {
    const frame = read('src/components/rewards/SnowGlobeFrame.tsx');
    expect(frame).toContain('onPanCommit?.(latest)');
    expect(frame).toMatch(/if \(!current\.moved\) \{\s*shakeGlobe\(\);\s*return;/);
  });
});

describe('normalizeFramePan', () => {
  it('centres when the row has nothing', () => {
    expect(normalizeFramePan(null)).toEqual({ x: 0, y: 0 });
    expect(normalizeFramePan(undefined)).toEqual({ x: 0, y: 0 });
    expect(normalizeFramePan({})).toEqual({ x: 0, y: 0 });
  });

  it('keeps a stored placement', () => {
    expect(normalizeFramePan({ x: 0.05, y: -0.03 })).toEqual({ x: 0.05, y: -0.03 });
  });

  it('clamps so no empty glass shows', () => {
    expect(normalizeFramePan({ x: 9, y: -9 })).toEqual({ x: FRAME_PAN_LIMIT, y: -FRAME_PAN_LIMIT });
  });

  it('ignores junk', () => {
    expect(normalizeFramePan({ x: 'abc', y: Number.NaN })).toEqual({ x: 0, y: 0 });
  });
});
