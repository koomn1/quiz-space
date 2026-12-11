import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Two things went wrong on the live site: the scene was cold when the box was tapped, and the
// reveal's cap was measured from the tap, so a slow download ate the opening. These keep both
// from coming back.
const source = readFileSync(join(process.cwd(), 'src/components/rewards/QuizGiftBox.tsx'), 'utf8');

describe('the gift box scene', () => {
  it('is warmed while the app is idle, not when the box is tapped', () => {
    expect(source).toContain('requestIdleCallback');
    expect(source).toMatch(/void loadGiftBoxScene\(\)/);
  });

  it('imports the scene once and shares it, so the warm-up and the box never download it twice', () => {
    expect(source).toContain('let giftBoxScene: Promise<unknown> | null = null;');
    expect(source).toContain('if (!giftBoxScene) giftBoxScene = import(');
    expect(source).toContain('loadChunkWithRecovery(() => loadGiftBoxScene()');
  });

  it('starts the reveal cap only once the scene is drawing', () => {
    expect(source).toContain('const [sceneDrawing, setSceneDrawing] = useState(false);');
    expect(source).toMatch(/requestAnimationFrame\(\(\) => \{\s*second = requestAnimationFrame/);
    expect(source).toContain('const budget = sceneDrawing ? GIFT_BOX_REVEAL_CAP_MS : GIFT_BOX_SCENE_WAIT_MS;');
    expect(source).toMatch(/\[open, unavailable, sceneDrawing\]/);
  });

  it('still has an outer wait, so a scene that never arrives cannot swallow the reward', () => {
    expect(source).toContain('export const GIFT_BOX_SCENE_WAIT_MS = 12000;');
    expect(source).toMatch(/setTimeout\(\(\) => setRevealed\(true\), budget\)/);
  });
});
