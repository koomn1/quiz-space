import { describe, expect, it } from 'vitest';
import { filterGroundedQuestions, normalizeGroundingText } from './transcriptionGrounding';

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
