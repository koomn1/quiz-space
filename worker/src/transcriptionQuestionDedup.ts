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
  const leftAnswer = normalizeArabicQuestionContent(left?.correctAnswer || left?.options?.[left?.correctIndex] || '');
  const rightAnswer = normalizeArabicQuestionContent(right?.correctAnswer || right?.options?.[right?.correctIndex] || '');
  return Boolean(leftAnswer) && leftAnswer === rightAnswer;
}

function completenessScore(question: any): number {
  const options = Array.isArray(question?.options) ? question.options : [];
  return options.length * 1_000_000 + String(question?.explanation || '').trim().length * 1_000 + String(question?.text || '').trim().length;
}

/** Merges questions with identical normalized correct answers, keeping the richest version. */
export function deduplicateSimilarQuestions<T extends Record<string, any>>(questions: T[]): {
  questions: T[];
  duplicatesDropped: number;
  duplicatePairs: Array<{ kept: T; dropped: T }>;
} {
  const kept: T[] = [];
  const duplicatePairs: Array<{ kept: T; dropped: T }> = [];
  for (const question of questions) {
    const duplicateIndex = kept.findIndex(existing => sameFactByConservativeOverlap(existing, question));
    if (duplicateIndex < 0) {
      kept.push(question);
      continue;
    }
    const existing = kept[duplicateIndex];
    if (completenessScore(question) > completenessScore(existing)) {
      kept[duplicateIndex] = question;
      duplicatePairs.push({ kept: question, dropped: existing });
    } else {
      duplicatePairs.push({ kept: existing, dropped: question });
    }
  }
  return { questions: kept.map((question, index) => ({ ...question, number: index + 1 })), duplicatesDropped: duplicatePairs.length, duplicatePairs };
}
