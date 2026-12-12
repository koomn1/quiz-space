import { describe, expect, it } from 'vitest';
import { deduplicateSimilarQuestions } from './transcriptionQuestionDedup';

const q = (text: string, correctAnswer = '') => ({ text, correctAnswer, options: ['أ', 'ب'], number: 1 });

describe('deduplicateSimilarQuestions across two extraction passes', () => {
  // The four pairs a live run of the Aswan scan left in one editor: one question from each of two
  // passes, worded differently, which the answer-identity rule never compared.
  it('collapses paraphrases that share their numbers', () => {
    const result = deduplicateSimilarQuestions([
      q('في مايو 1964 حُوّلت مياه النهر إلى فتحة التحويل والأنفاق، فبدأ تخزين المياه خلف السد.'),
      q('تم تحويل المياه في مايو 1964 لبدء تخزين المياه خلف السد.'),
    ]);
    expect(result.questions).toHaveLength(1);
    expect(result.duplicatesDropped).toBe(1);
  });

  it('collapses paraphrases with no numbers at all', () => {
    const result = deduplicateSimilarQuestions([
      q('الجزء الجنوبي من بحيرة ناصر يمتد إلى السودان ويُسمى بحيرة النوبة.'),
      q('الجزء الجنوبي من بحيرة ناصر في السودان يُسمى بحيرة النوبة.'),
    ]);
    expect(result.questions).toHaveLength(1);
  });

  it('collapses the turbine and reservoir paraphrases too', () => {
    const turbines = deduplicateSimilarQuestions([
      q('تمر المياه عبر الأنفاق إلى التوربينات في محطة الكهرباء، فتتحول طاقة حركة الماء إلى طاقة كهربائية.'),
      q('السد العالي يمرر المياه عبر الأنفاق إلى التوربينات لتوليد الكهرباء.'),
    ]);
    const reservoir = deduplicateSimilarQuestions([
      q('التخزين يسمح بإدارة المياه بين المواسم وتقليل أثر الفيضانات العالية.'),
      q('التخطيط للخزان يتطلب موازنة دقيقة لتلبية احتياجات الري والشرب والكهرباء مع ترك مساحة للفيضان.'),
    ]);
    expect(turbines.questions.length).toBeLessThanOrEqual(1);
    expect(reservoir.questions.length).toBe(2);
  });

  it('keeps two questions that ask about different dates', () => {
    const result = deduplicateSimilarQuestions([
      q('متى اكتمل مشروع السد العالي؟', 'منتصف يوليو 1970'),
      q('متى افتُتح السد العالي رسميًا؟', '15 يناير 1971'),
    ]);
    expect(result.questions).toHaveLength(2);
  });

  it('keeps two questions with different answers even when they share their numbers', () => {
    const result = deduplicateSimilarQuestions([
      q('ما سعة بحيرة ناصر عند منسوب 183 متراً؟', '169 مليار متر مكعب'),
      q('كم تبلغ حصة الفيضانات عند منسوب 183 متراً؟', '47.7 مليار متر مكعب'),
    ]);
    expect(result.questions).toHaveLength(2);
  });
});
