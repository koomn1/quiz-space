import { describe, expect, it } from 'vitest';
import { describeEmptyGeneration, filterGroundedQuestions, normalizeGroundingText } from './transcriptionGrounding';

const transcript = `--- صفحة 1 ---
يقع السد العالي جنوب مدينة أسوان على بعد نحو ٧ كيلومترات.
بدأ التنفيذ في 9 يناير 1960، وحُوّلت المياه في مايو 1964.
تبلغ سعة بحيرة ناصر 169 مليار متر مكعب عند منسوب 183 متراً.
جزء من بحيرة ناصر يمتد إلى السودان باسم بحيرة النوبة.
تبلغ حصة الفيضانات 47.7 مليار متر مكعب، والتخزين الميت نحو 31.6 مليار متر مكعب.
`;

function q(text: string, options: string[] = [], explanation = '') {
  return { text, options, correctAnswer: options[0] || '', explanation };
}

describe('filterGroundedQuestions', () => {
  it('normalizes Arabic digits and spelling marks before matching', () => {
    expect(normalizeGroundingText('أَسْوَان ٧ ۷')).toBe('اسوان 7 7');
    const result = filterGroundedQuestions([q('كم يبعد السد العالي عن أسوان؟', ['٧ كيلومترات'])], transcript);
    expect(result.questions).toHaveLength(1);
    expect(result.dropped).toEqual([]);
  });

  it('keeps paraphrased phrasing when its numbers, dates and named entities are source-grounded', () => {
    const result = filterGroundedQuestions([
      q('متى بدأ تنفيذ السد العالي؟', ['9 يناير 1960'], 'بدأ المشروع في 9 يناير 1960.'),
      q('إلى أي دولة يمتد الجزء الجنوبي من البحيرة؟', ['السودان'], 'يسمى الجزء الممتد بحيرة النوبة.'),
    ], transcript);
    expect(result.questions).toHaveLength(2);
    expect(result.dropped).toEqual([]);
  });

  it('drops unsupported numbers, percentages, dates and named entities, including those in distractors/explanations', () => {
    const result = filterGroundedQuestions([
      q('ما مقدار السعة؟', ['89.7%'], 'تبلغ السعة 89.7%.'),
      q('متى بُني السد؟', ['15 يناير 1971']),
      q('ما أثر ارتفاع البحر؟', ['الخليج العربي'], 'يرتفع مستوى سطح البحر في الخليج العربي.'),
      q('ما قيمة التخزين؟', ['169 مليار متر مكعب', '350 مليار متر مكعب']),
    ], transcript);
    expect(result.questions).toEqual([]);
    expect(result.dropped.map(row => row.token)).toEqual(expect.arrayContaining([
      '89.7', '%', '15', '1971', 'الخليج العربي', '350',
    ]));
  });

  it('preserves non-numeric generic distractors that do not introduce a checked entity', () => {
    const result = filterGroundedQuestions([
      q('في أي تاريخ بدأ التنفيذ؟', ['9 يناير 1960', 'في الصيف', 'بعد اكتمال التخطيط']),
    ], transcript);
    expect(result.questions).toHaveLength(1);
    expect(result.dropped).toEqual([]);
  });

  it('reports every offending token once per question and preserves original question indices', () => {
    const result = filterGroundedQuestions([
      q('ما قيمة 999 في باريس؟'),
      q('متى بدأ التنفيذ؟', ['9 يناير 1960']),
    ], transcript);
    expect(result.questions).toHaveLength(1);
    expect(result.dropped).toEqual([
      { index: 1, token: '999' },
    ]);
  });
});

describe('describeEmptyGeneration', () => {
  const base = {
    sectionCount: 1,
    sectionsProcessed: 1,
    sectionsFailed: 0,
    questionsProposed: 80,
    droppedByReason: { tooFewOptions: 0, unresolvableAnswerKey: 0, unsupportedGrounding: 0, duplicates: 0 },
  };

  it('names the dominant drop reason with its count', () => {
    const result = describeEmptyGeneration({ ...base, droppedByReason: { ...base.droppedByReason, unresolvableAnswerKey: 80 } });
    expect(result.reason).toBe('all_dropped');
    expect(result.sentence).toContain('80');
    expect(result.sentence).toContain('مفتاح الإجابة');
  });

  it('says the model returned nothing when nothing was proposed', () => {
    const result = describeEmptyGeneration({ ...base, questionsProposed: 0 });
    expect(result.reason).toBe('model_returned_nothing');
    expect(result.sentence).toContain('لم يُرجع النموذج أي سؤال');
  });

  it('reports every failed section when none produced questions', () => {
    const result = describeEmptyGeneration({ ...base, sectionsProcessed: 0, sectionsFailed: 1, questionsProposed: 0 });
    expect(result.reason).toBe('sections_failed');
    expect(result.sentence).toContain('فشل تحليل كل الأجزاء');
  });

  it('does not blame the model for a section that threw', () => {
    const result = describeEmptyGeneration({ ...base, sectionsProcessed: 0, sectionsFailed: 1 });
    expect(result.reason).not.toBe('model_returned_nothing');
  });
});
