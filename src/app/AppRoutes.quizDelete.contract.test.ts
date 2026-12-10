import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A missing file reads as empty so the assertions, not a stack trace, say what broke.
const read = (relative: string) => {
  try {
    return readFileSync(new URL(relative, import.meta.url), 'utf8');
  } catch {
    return '';
  }
};

const routes = read('./AppRoutes.tsx');
const library = read('../pages/MyQuizzes.tsx');
const row = read('../components/QuizSwipeDeleteRow.tsx');
const swipeRow = read('../components/reactbits/SwipeRow.tsx');

describe('deleting a quiz keeps the reader where they were', () => {
  it('drops the quiz from the list instead of refetching the whole catalog', () => {
    const handlers = routes.split('await deleteQuiz(quizId);').slice(1);
    expect(handlers).toHaveLength(3);
    for (const handler of handlers) {
      expect(handler.slice(0, 600)).toContain('removeQuizFromCatalog(quizId);');
      expect(handler.slice(0, 600)).not.toContain('fetchQuizzesList');
    }
  });

  it('renders every library card through the React Bits swipe row', () => {
    expect(library).toContain("import { QuizSwipeDeleteRow } from '../components/QuizSwipeDeleteRow';");
    expect(library).toContain('<QuizSwipeDeleteRow');
    expect(library).toContain('collapse={collapsingId === quiz.id}');
    expect(library).toContain('onCollapsed={handleRowCollapsed}');
  });

  it('confirms first, collapses the card, and deletes when the collapse is over', () => {
    expect(library).toContain('else setCollapsingId(target.id);');
    expect(library).not.toContain('onDeleteQuiz(id)');
    expect(library).toContain('if (collapsingId !== quizId) return;');
    expect(library).toContain('onDeleteQuiz(quizId);');
  });

  it('does not replay the entrance animation over the cards that stayed', () => {
    expect(library).toContain('.my-quiz-card-wrapper:not([data-entered])');
  });

  it('uses the vendored React Bits collapse rather than a fade of its own', () => {
    expect(row).toContain("import SwipeRow, { type SwipeAction } from './reactbits/SwipeRow';");
    expect(row).toContain('collapse={collapse}');
    expect(row).toContain('onCollapsed={() => onCollapsed(quizId)}');
    expect(swipeRow).toContain("setPhase('collapsing')");
    expect(swipeRow).toContain('data-phase={phase}');
  });
});
