import { describe, expect, it } from 'vitest';
import { buildTranscriptionDedupPrompt } from './transcriptionDedupPrompt';
import { buildTranscriptionQuizPrompt } from './transcriptionQuizPrompt';
import { deduplicateSimilarQuestions, normalizeArabicQuestionContent } from './transcriptionQuestionDedup';

describe('buildTranscriptionQuizPrompt', () => {
  it('instructs the composer to compare tested facts before writing each item', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', '');
    expect(prompt).toContain('قبل إضافة سؤال جديد');
    expect(prompt).toContain('سجّل الحقيقة التي يختبرها');
    expect(prompt).toContain('كل حقيقة تعليمية مفيدة مختلفة في هذا الجزء');
    expect(prompt).toContain('مرّ على النص من أوله إلى آخره');
    expect(prompt).toContain('قارن الحقيقة المقصودة دلاليًا');
    expect(prompt).toContain('ادمجهما في سؤال واحد');
  });

  it('keeps different quantities distinct and requires an honest post-dedup count', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', '');
    expect(prompt).toContain('أما السعة القصوى والتخزين الميت فحقيقتان مختلفتان');
    expect(prompt).toContain('عدد الأسئلة هو عدد الحقائق المفيدة المختلفة');
    expect(prompt).toContain('لا تملأ العدد بأسئلة جديدة لتعويض المكرر');
    expect(prompt).toContain('أخرج الأسئلة المحتفظ بها فقط وبترقيم متتابع');
  });

  it('asks the second pass to compare the complete candidate list against the transcript and return an honest count', () => {
    const prompt = buildTranscriptionDedupPrompt(
      '--- صفحة 1 ---\nنص المصدر الكامل.',
      { questions: [{ number: 1, text: 'سؤال مرشح', correctAnswer: 'مايو 1964' }] },
      ['mcq'],
    );
    expect(prompt).toContain('راجع مجموعة الأسئلة كلها معًا');
    expect(prompt).toContain('قارن سجل كل سؤال بجميع السجلات الأخرى');
    expect(prompt).toContain('عدد الأسئلة الفريدة فقط');
    expect(prompt).toContain('الاختبار المرشح كاملًا');
    expect(prompt).toContain('التفريغ الكامل');
  });

  it('normalizes Arabic alef, ya, diacritics, and tatweel', () => {
    expect(normalizeArabicQuestionContent('إِحْتِفَالٌ بـالْعَـالِي')).toBe('احتفال بالعالي');
  });

  it('drops a same-answer near-duplicate with very high content overlap and keeps the fuller options', () => {
    const result = deduplicateSimilarQuestions([
      { number: 1, text: 'متى تم افتتاح السد العالي رسميًا؟', correctAnswer: '15 يناير 1971', options: ['15 يناير 1971', '1960'] },
      { number: 2, text: 'متى افتتح السد العالي رسميًا؟', correctAnswer: '15 يناير 1971', options: ['15 يناير 1971', '1960', '1964', '1970'] },
    ]);
    expect(result.duplicatesDropped).toBe(1);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].options).toHaveLength(4);
    expect(result.questions[0].number).toBe(1);
  });

  it('does not merge distinct facts that share the same answer but have low content overlap', () => {
    const result = deduplicateSimilarQuestions([
      { number: 1, text: 'متى تم افتتاح السد العالي رسميا', correctAnswer: '15 يناير 1971', options: ['15 يناير 1971', '1960', '1964', '1970'] },
      { number: 2, text: 'متى وقع افتتاح المتحف القومي في القاهرة', correctAnswer: '15 يناير 1971', options: ['15 يناير 1971', '1960', '1964', '1970'] },
    ]);
    expect(result.duplicatesDropped).toBe(0);
    expect(result.questions).toHaveLength(2);
  });
});

describe('question phrasing requirement', () => {
  const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', 'استخرج الأسئلة الموجودة فقط');

  it('requires every row to be phrased as a question', () => {
    expect(prompt).toContain('كل صف في questions يجب أن يكون سؤالًا، لا جملة خبرية');
  });

  it('forbids adding facts to make a statement interrogative, and drops what cannot be turned', () => {
    expect(prompt).toContain('لا تضف واقعة أو رقمًا أو اسمًا غير موجود في المصدر');
    expect(prompt).toContain('يُحذف ولا يُخرَج كجملة خبرية');
  });

  it('names the description case so a topic line is not shipped as a row', () => {
    expect(prompt).toContain('الوصف العام للموضوع ليس سؤالًا');
  });
});
