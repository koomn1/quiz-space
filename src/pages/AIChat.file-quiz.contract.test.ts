import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/pages/AIChat.tsx'), 'utf8');

describe('Cosmo does not generate quizzes', () => {
  it('answers quiz-creation asks with a pointer to the generate button, before any chat request', () => {
    expect(source).toContain('isQuizCreationRequest(trimmed)');
    expect(source).toContain("actions: [{ type: 'navigate', page: 'create' }]");
  });

  it('no longer opens the in-chat quiz studio from the composer', () => {
    expect(source).not.toContain("=== '/quiz'");
    expect(source).not.toContain('requestedFileQuiz');
  });
});
