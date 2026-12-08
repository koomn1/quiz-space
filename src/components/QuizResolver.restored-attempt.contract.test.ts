import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/components/QuizResolver.tsx'), 'utf8');

/**
 * The real sequence this pins: open a quiz whose stored session says it is completed but holds no
 * answers (the answers were never written, or the stored session outlived them). The auto-save used
 * to submit that as an all-null answer set, the server refused it, and the result screen sat on
 * "جارٍ اعتماد الدرجة من الخادم" with no score and no way out. The guard has to run before the
 * submit call, and only for a restored completed session, so a timed-out live attempt still saves.
 */
describe('a restored completed session with no answers is never submitted', () => {
  const guardAt = source.indexOf('if (restoredCompletedRef.current && !recordedAnswers.some');
  const submitAt = source.indexOf('await submitQuizAttempt(');

  it('guards before the submit call', () => {
    expect(guardAt).toBeGreaterThan(-1);
    expect(submitAt).toBeGreaterThan(guardAt);
  });

  it('adopts the score the server already holds when there is one', () => {
    const guard = source.slice(guardAt, submitAt);
    expect(guard).toContain('getCompletionsByQuizId(quizId)');
    expect(guard).toContain('setAuthoritativeScore(storedBest.score)');
    expect(guard).toContain('revealPrivateAnswerReview(storedBest.id, storedBest.score)');
  });

  it('says so plainly when the server holds no result for this quiz', () => {
    const guard = source.slice(guardAt, submitAt);
    expect(guard).toContain('setAttemptHasNoAnswers(true)');
    expect(source).toContain('لا توجد إجابات محفوظة لهذه المحاولة');
  });

  it('only skips a session restored as completed, so a timed-out live attempt still saves', () => {
    expect(source).toContain('if (parsed.isQuizCompleted === true) restoredCompletedRef.current = true;');
  });

  it('clears the flag when the student retakes', () => {
    expect(source).toContain('restoredCompletedRef.current = false;');
    expect(source).toContain('setAttemptHasNoAnswers(false);');
  });
});
