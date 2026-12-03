import { describe, expect, it } from 'vitest';
import { isQuizCreationRequest } from './AIChat';

describe('isQuizCreationRequest', () => {
  it('catches creation and extraction asks', () => {
    for (const t of ['اعمل لي كويز عن الخلية', 'ولّد اختبار من الملف', 'استخرج كل الأسئلة', 'اختبرني في الفيزياء', 'create a quiz about cells']) expect(isQuizCreationRequest(t)).toBe(true);
  });
  it('lets normal chat and tool asks through', () => {
    for (const t of ['ابحث في كويزاتي عن الأحياء', 'اشرح لي الخلية', 'لخص هذا النص', 'افتح صفحة الاختبارات', 'hello', 'show my quizzes']) expect(isQuizCreationRequest(t)).toBe(false);
  });
});
