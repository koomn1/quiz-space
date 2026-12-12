import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const extraFeatures = readFileSync(new URL('./ExtraFeatures.tsx', import.meta.url), 'utf8');
const appRoutes = readFileSync(new URL('../app/AppRoutes.tsx', import.meta.url), 'utf8');

function exploreSectionSource(): string {
  const start = extraFeatures.indexOf('export function ExploreSection');
  expect(start).toBeGreaterThan(-1);
  const rest = extraFeatures.slice(start + 1);
  const next = rest.indexOf('\nexport function ');
  return next === -1 ? rest : rest.slice(0, next);
}

describe('explore card actions', () => {
  // The card renders edit and delete only for its owner or an admin, and it reads that from these
  // props. Explore used to render the card without them, so the buttons existed and never showed.
  it('gives the explore card the owner, the admin flag and both handlers', () => {
    const source = exploreSectionSource();
    const cardStart = source.indexOf('<InteractiveQuizCard');
    expect(cardStart).toBeGreaterThan(-1);
    const card = source.slice(cardStart, source.indexOf('/>', cardStart));
    for (const prop of ['currentUserId={currentUserId}', 'isAdmin={isAdmin}', 'onEditQuiz={onEditQuiz}', 'onDeleteClick={onDeleteClick}']) {
      expect(card).toContain(prop);
    }
  });

  it('accepts the three props on ExploreSection itself', () => {
    const source = exploreSectionSource();
    for (const prop of ['isAdmin?: boolean', 'onEditQuiz?: (quiz: Quiz) => void', 'onDeleteClick?: (quizId: string) => void']) {
      expect(source).toContain(prop);
    }
  });

  // A prop that is declared and never supplied defaults to undefined, which is the same silent
  // failure as the one above one level up. AppRoutes is the only caller of ExploreSection.
  it('supplies them from AppRoutes', () => {
    const start = appRoutes.indexOf('<LazyExploreSection');
    expect(start).toBeGreaterThan(-1);
    const block = appRoutes.slice(start, appRoutes.indexOf('/>', start));
    for (const prop of ['isAdmin={isAdminUser}', 'onEditQuiz={', 'onDeleteClick={']) {
      expect(block).toContain(prop);
    }
  });
});
