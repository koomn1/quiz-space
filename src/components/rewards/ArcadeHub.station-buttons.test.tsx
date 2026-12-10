import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArcadeHub } from './ArcadeHub';

// The lobby cards used to be a div with an onClick and a span for the call to
// action, so the only control that started a game could not be reached by
// keyboard or announced by a screen reader. Each station now ends in a real
// button, and the card stays clickable for the mouse.
const STATIONS = [
  { label: 'ادخل غرفة الصندوق', guide: 'games-chest' },
  { label: 'ابدأ التدوير الآن', guide: 'games-wheel' },
  { label: 'العب كلمة السر', guide: 'games-secret' },
  { label: 'العب الذاكرة', guide: 'games-memory' },
  { label: 'عرض لوحة الصدارة والمسار', guide: 'games-leaderboard' },
];

const source = readFileSync(new URL('./ArcadeHub.tsx', import.meta.url), 'utf8');

describe('the arcade hub starts every station from a real button', () => {
  const html = renderToStaticMarkup(<ArcadeHub userId="" />);

  it('renders one labelled submit-safe button per station', () => {
    for (const { label } of STATIONS) {
      expect(html).toMatch(new RegExp(`<button[^>]*type="button"[^>]*>${label}</button>`));
    }
  });

  it('leaves no station call to action as a clickable span', () => {
    expect(source).not.toMatch(/<span[^>]*group-hover:translate-x-1[^>]*>/);
    for (const { label } of STATIONS) {
      expect(source).not.toMatch(new RegExp(`<span[^>]*>\\s*${label}\\s*</span>`));
    }
  });

  it('keeps the card itself clickable so the whole tile still opens the station', () => {
    for (const { guide } of STATIONS) {
      expect(html).toContain(`data-guide="${guide}"`);
    }
  });
});
