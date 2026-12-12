import { normalizeAnswerText } from './extraction/schemas';

const ARABIC_DIACRITICS_AND_TATWEEL = /[\u064B-\u065F\u0670\u0640]/gu;
const ARABIC_ALEF_VARIANTS = /[أإآٱ]/gu;
const ARABIC_YA_VARIANTS = /[ىئ]/gu;
const CONTENT_STOP_WORDS = new Set([
  'ما', 'ماذا', 'متى', 'كيف', 'كم', 'هل', 'هو', 'هي', 'في', 'من', 'إلى', 'على', 'عن',
  'ماهو', 'ماهي', 'الذي', 'التي', 'هذا', 'هذه', 'ذلك', 'تلك', 'كان', 'كانت', 'تم', 'يتم',
  'تبلغ', 'يبلغ', 'تقريبًا', 'تقريبا', 'نحو', 'حوالي', 'أي', 'احدى', 'إحدى', 'وما', 'وهو', 'وهي',
]);

/** Normalizes Arabic spelling and removes diacritics for conservative comparison. */
export function normalizeArabicQuestionContent(value: unknown): string {
  return normalizeAnswerText(value)
    .replace(ARABIC_DIACRITICS_AND_TATWEEL, '')
    .replace(ARABIC_ALEF_VARIANTS, 'ا')
    .replace(ARABIC_YA_VARIANTS, 'ي')
    .replace(/[ؤ]/gu, 'و')
    .replace(/[ـ\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function contentWords(question: any): Set<string> {
  const normalized = normalizeArabicQuestionContent(question?.text || '');
  return new Set(normalized.split(' ').map(word => word.replace(/^و(?=.{3,})/u, '')).filter(word => word.length > 1 && !CONTENT_STOP_WORDS.has(word)));
}

function sameFactByConservativeOverlap(left: any, right: any): boolean {
  const leftAnswer = normalizeArabicQuestionContent(left?.correctAnswer);
  const rightAnswer = normalizeArabicQuestionContent(right?.correctAnswer);
  // Two different answers mean two different facts, and that rule stays absolute.
  if (leftAnswer && rightAnswer && leftAnswer !== rightAnswer) return false;
  const a = contentWords(left);
  const b = contentWords(right);
  if (a.size < 3 || b.size < 3) return false;
  const sharedWords = [...a].filter(word => b.has(word));
  const overlap = sharedWords.length / Math.min(a.size, b.size);
  const jaccard = sharedWords.length / Math.max(1, new Set([...a, ...b]).size);
  if (overlap >= 0.8 && jaccard >= 0.65) return true;
  // Paraphrases were slipping through: two rows can ask the same thing in different words and
  // still share well under 80 percent of their wording, especially when only one of them kept an
  // answer. When one side has no answer, or the answers agree, they are the same fact if they
  // share the numbers they mention and at least half their content.
  const aNumbers = [...a].filter(word => /^\d/.test(word));
  const bNumbers = [...b].filter(word => /^\d/.test(word));
  const numbersAgree = aNumbers.length === 0 && bNumbers.length === 0
    ? true
    : aNumbers.some(number => bNumbers.includes(number));
  return numbersAgree && overlap >= 0.5 && jaccard >= 0.35;
}

function completenessScore(question: any): number {
  const options = Array.isArray(question?.options) ? question.options : [];
  return options.length * 100 + String(question?.text || '').trim().length + String(question?.explanation || '').trim().length * 0.2;
}

/** Merges only pairs with the same normalized answer and very high content-word overlap. */
export function deduplicateSimilarQuestions<T extends Record<string, any>>(questions: T[]): {
  questions: T[];
  duplicatesDropped: number;
  duplicatePairs: Array<{ kept: string; dropped: string }>;
} {
  const kept: T[] = [];
  const duplicatePairs: Array<{ kept: string; dropped: string }> = [];
  for (const question of questions) {
    const duplicateIndex = kept.findIndex(existing => sameFactByConservativeOverlap(existing, question));
    if (duplicateIndex < 0) {
      kept.push(question);
      continue;
    }
    const existing = kept[duplicateIndex];
    if (completenessScore(question) > completenessScore(existing)) {
      kept[duplicateIndex] = question;
      duplicatePairs.push({ kept: question.text, dropped: existing.text });
    } else {
      duplicatePairs.push({ kept: existing.text, dropped: question.text });
    }
  }
  return { questions: kept.map((question, index) => ({ ...question, number: index + 1 })), duplicatesDropped: duplicatePairs.length, duplicatePairs };
}
