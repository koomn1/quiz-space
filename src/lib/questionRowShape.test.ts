import { describe, expect, it } from 'vitest';
import { isQuestionRow } from './questionRowShape';

describe('isQuestionRow', () => {
  it('drops the topic description a live run put in as row 1', () => {
    expect(isQuestionRow({ text: 'اختبار يغطي المعلومات الأساسية عن السد العالي وبحيرة ناصر كما وردت في النص.', options: [], type: 'essay' })).toBe(false);
  });

  it('keeps a row with choices even when it is worded as a statement', () => {
    expect(isQuestionRow({ text: 'السد العالي يقع جنوب مدينة أسوان.', options: ['صح', 'خطأ'], type: 'mcq' })).toBe(true);
  });

  it('keeps a question with no choices', () => {
    expect(isQuestionRow({ text: 'أين يقع السد العالي؟', options: [], type: 'essay' })).toBe(true);
    expect(isQuestionRow({ text: 'What is welfare?', options: [], type: 'essay' })).toBe(true);
  });

  it('keeps a row that carries an answer', () => {
    expect(isQuestionRow({ text: 'موقع السد العالي', options: [], correctAnswer: 'جنوب أسوان', type: 'essay' })).toBe(true);
  });
});
