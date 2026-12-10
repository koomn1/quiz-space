import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const db = readFileSync(new URL('./db.ts', import.meta.url), 'utf8');
const card = readFileSync(new URL('../components/InteractiveQuizCard.tsx', import.meta.url), 'utf8');
const mockExam = readFileSync(new URL('../components/MockExamPanel.tsx', import.meta.url), 'utf8');
const migration = readFileSync(
  new URL('../../supabase/migrations/20261210083000_quizzes_question_count.sql', import.meta.url),
  'utf8',
);

describe('quiz list payload contract', () => {
  it('asks the catalog for the stored count instead of the questions array', () => {
    const listColumns = db.slice(db.indexOf('const QUIZ_LIST_COLUMNS'), db.indexOf('].join'));
    expect(listColumns).toContain("'question_count'");
    expect(listColumns).not.toContain("'questions'");
    expect(db).toContain('return fetchQuizCatalog(QUIZ_LIST_COLUMNS)');
  });

  it('keeps the generated column the count comes from', () => {
    expect(migration).toContain('generated always as (jsonb_array_length(questions)) stored');
  });

  it('loads one card\'s questions only when a panel needs them, and without the key for a guest', () => {
    // Pinned as the two-argument call on purpose: dropping the play flag would put a guest
    // back on the column that still carries the answers, and a prefix match would pass for
    // both the right and the wrong call.
    expect(card).toContain('getQuizQuestions(quiz.id, { play: isGuestIdentity(currentUserId) })');
    expect(card).not.toContain('getQuizQuestions(quiz.id)');
    expect(card).not.toContain('previewPanel');
  });

  it('gives the mock exam its own full read instead of the catalog list', () => {
    expect(mockExam).toContain('getQuizzesWithQuestions()');
  });
});
