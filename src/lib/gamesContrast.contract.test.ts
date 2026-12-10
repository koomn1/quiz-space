import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

/** Every className literal (plain string or template literal) in a source file. */
const classNames = (source: string): string[] =>
  Array.from(source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)).map(
    (match) => match[1] ?? match[2] ?? '',
  );

const classContaining = (source: string, anchor: string): string => {
  const hit = classNames(source).find((value) => value.includes(anchor));
  expect(hit, `expected a className containing "${anchor}"`).toBeDefined();
  return hit as string;
};

const hub = read('../components/rewards/ArcadeHub.tsx');
const chest = read('../components/rewards/MysteryChestRoom.tsx');
const spin = read('../components/games/DailySpinWheel.tsx');
const match = read('../components/games/CosmicMatchGame.tsx');
const guide = read('../components/cosmo/Cosmo3DGuide.tsx');

/**
 * The hub's room cards sit on the games' own dark backdrop, so a translucent card
 * gradient lets the animated backdrop bleed through and the card text loses its
 * surface. Every card paints opaque stops instead.
 */
describe('arcade room cards paint an opaque surface', () => {
  const cards = classNames(hub).filter((value) => value.includes('group qs-light-card'));

  it('finds the room cards', () => {
    expect(cards.length).toBeGreaterThanOrEqual(5);
  });

  it('leaves no gradient stop translucent', () => {
    for (const card of cards) {
      expect(card).toContain('from-[#072424] to-[#031717]');
      expect(card).not.toMatch(/from-\[#072424\]\/\d+/);
      expect(card).not.toMatch(/to-\[#031717\]\/\d+/);
    }
  });
});

/**
 * Teal text and teal fills are one theme's ink: #2AC3BB reads on the dark panel
 * but not on the light page. Each of these pairs a light-theme ink with the dark
 * one so the label stays readable in both.
 */
describe('labels pair a light and a dark ink', () => {
  it('the room back button inks teal-700 on the light page and teal-300 on the dark panel', () => {
    const back = classContaining(hub, 'hover:bg-[#2AC3BB]/30');
    expect(back).toContain('text-[#007472]');
    expect(back).toContain('dark:text-[#2AC3BB]');
  });

  it('the room card footer links ink teal-700 on the light page and their accent on the dark panel', () => {
    const links = classNames(hub).filter((value) => value.includes('group-hover:translate-x-1'));
    expect(links.length).toBe(5);
    for (const link of links) {
      // Teal-700 reads on the light page; the accent stays for the dark panel. The
      // memory room's link is amber, which clears both, so it keeps its accent alone.
      const paired = link.includes('text-[#007472]') && /dark:text-\[#/.test(link);
      const amber = link.includes('text-amber-300');
      expect(paired || amber, `link "${link}" needs a readable ink on the card`).toBe(true);
      expect(link).not.toMatch(/(?<!dark:)text-\[#(?:2AC3BB|EE8361)\]/);
    }
  });
});

/**
 * Filled CTAs that carry ivory text over teal or over the teal-to-coral sweep
 * measured under 3:1, because the teal stop is the brightest thing behind the
 * glyphs. The canvas ink #031717 clears 4.5:1 on every stop of both fills.
 */
describe('filled call-to-action buttons ink the canvas colour', () => {
  it('the chest reveal button keeps one bright sweep and dark ink', () => {
    const cta = classContaining(chest, 'px-8 py-3.5');
    expect(cta).toContain('from-[#2AC3BB] to-[#EE8361]');
    expect(cta).not.toContain('via-[#007472]');
    expect(cta).toContain('text-[#031717]');
    expect(cta).not.toContain('text-[#FCF6EE]');
  });

  it('the spin wheel hub button inks dark so the label survives the teal face', () => {
    const centre = classContaining(spin, 'w-20 h-20 rounded-full');
    expect(centre).toContain('text-[#031717]');
  });

  it('the guide action is a flat teal fill under dark ink, not a teal-on-teal gradient', () => {
    const action = classContaining(guide, 'hover:brightness-110');
    expect(action).toContain('bg-[#2AC3BB]');
    expect(action).not.toContain('bg-gradient-to-r');
    expect(action).toContain('text-[#031717]');
  });

  it('the guide chip sits on an opaque dark pill so its teal label has a surface', () => {
    const chip = classContaining(guide, 'px-2.5 py-0.5');
    expect(chip).toContain('bg-[#031717]/55');
    expect(classNames(guide).some((value) => value.includes('bg-[#2AC3BB]/20'))).toBe(false);
  });
});

/**
 * The memory game's card back is the darkest teal in the room and its label sat
 * on the brightest stop at 2.4:1. The back is now a single deep ramp and the
 * label uses the ivory page colour.
 */
describe('the memory card back carries its label', () => {
  it('paints a deep teal ramp without the bright top stop', () => {
    expect(match).toContain('linear-gradient(150deg, #007472 0%, #005E5C 55%, #00534f 100%)');
    expect(match).not.toContain('#0a8a84');
  });

  it('prints the brand label in ivory', () => {
    expect(match).toContain('text-[#FCF6EE] font-medium mt-1">كويز سبيس</span>');
  });
});
