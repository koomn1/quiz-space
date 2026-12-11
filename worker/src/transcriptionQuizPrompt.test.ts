import { describe, expect, it } from 'vitest';
import { buildTranscriptionDedupPrompt } from './transcriptionDedupPrompt';
import { buildTranscriptionQuizPrompt } from './transcriptionQuizPrompt';
import { deduplicateSimilarQuestions, normalizeArabicQuestionContent } from './transcriptionQuestionDedup';

describe('buildTranscriptionQuizPrompt', () => {
  it('instructs the composer to compare tested facts before writing each item', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', '');
    expect(prompt).toContain('قبل إضافة سؤال جديد');
    expect(prompt).toContain('سجّل الحقيقة التي يختبرها');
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

  it('deduplicates every identical normalized correct answer even when wording differs, keeping more options then longer explanation', () => {
    const result = deduplicateSimilarQuestions([
      { number: 1, text: 'في أي تاريخ بدأ التنفيذ؟', type: 'mcq', correctAnswer: '9 يناير 1960', options: ['9 يناير 1960', '1964'], explanation: 'بدء التنفيذ.' },
      { number: 2, text: 'متى بدأ مشروع السد؟', type: 'mcq', correctAnswer: '9 يناير 1960', options: ['9 يناير 1960', '1964', '1970', '1971'], explanation: 'بدأ تنفيذ المشروع في 9 يناير 1960، بينما بقية التواريخ تخص مراحل أخرى من المشروع.' },
    ]);
    expect(result.duplicatesDropped).toBe(1);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].number).toBe(1);
    expect(result.questions[0].text).toBe('متى بدأ مشروع السد؟');
    expect(result.questions[0].options).toHaveLength(4);
    expect(result.duplicatePairs[0].dropped).toMatchObject({text:'في أي تاريخ بدأ التنفيذ؟'});
    expect(result.duplicatePairs[0].kept).toMatchObject({text:'متى بدأ مشروع السد؟'});
  });

  it('keeps questions with different normalized correct answers, even when wording overlaps', () => {
    const result = deduplicateSimilarQuestions([
      { number: 1, text: 'متى تم افتتاح السد العالي رسميا', correctAnswer: '15 يناير 1971', options: ['15 يناير 1971', '1960', '1964', '1970'] },
      { number: 2, text: 'متى وقع افتتاح السد العالي للمرة الأولى', correctAnswer: '9 يناير 1960', options: ['9 يناير 1960', '1971', '1964', '1970'] },
    ]);
    expect(result.duplicatesDropped).toBe(0);
    expect(result.questions).toHaveLength(2);
  });
});
