import type { AllowedQuestionType } from './types';

export function sourceFileBaseName(sourceFileName: string | null | undefined): string {
  const baseName = String(sourceFileName || '').split(/[\\/]/).pop() || '';
  return baseName
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export function deriveQuizTitle(sourceFileName: string | null | undefined, sourceText = ''): string {
  const lines = sourceText.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 20);
  const heading = lines.find(line =>
    line.length >= 3 && line.length <= 100 &&
    !/^\d{1,4}[.)\-:]/.test(line) &&
    !/^(?:question|choose the correct|put true|answer the questions|answer key|مفتاح|اختر|ضع|أجب)/i.test(line) &&
    !/^[A-H][.)\-:]/i.test(line)
  );
  if (heading) return heading.replace(/\s+/g, ' ').trim();
  return sourceFileBaseName(sourceFileName) || 'اختبار مستخرج من الملف';
}

export function isGenericQuizTitle(value: unknown): boolean {
  const normalized = String(value || '').trim().toLocaleLowerCase();
  return !normalized || ['extracted quiz', 'اختبار مستخرج', 'اختبار مستخرج من الملف'].includes(normalized);
}

// A solved sheet marks its answer inside the option text itself (a tick beside the correct choice).
// Those glyphs are layout, not content, so they must not decide whether an answer key resolves.
const SOLUTION_MARKER_CHARS = /[\u2713\u2714\u2611\u2705\u2717\u2718\u25CF\u25C9\u25CB\u25A0\u25A1\u2605\u2606\u2022\u00B7]/gu;
export function hasSolutionMarker(value: unknown): boolean {
  return /[\u2713\u2714\u2611\u2705\u2717\u2718\u25CF\u25C9\u25CB\u25A0\u25A1\u2605\u2606\u2022\u00B7]/u.test(String(value ?? ''));
}
export function stripSolutionMarkers(value: unknown): string {
  return String(value ?? '').replace(SOLUTION_MARKER_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeAnswerText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(SOLUTION_MARKER_CHARS, ' ')
    .replace(/[\u064B-\u065F\u0670]/gu, '')
    .replace(/[.,،؛:!?؟"'`()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

export function normalizeTrueFalseOptions(questionText: string, options: string[]): string[] {
  const hasArabicQuestion = /[\u0600-\u06ff]/u.test(questionText);
  const hasArabicOptions = options.some(option => /[\u0600-\u06ff]/u.test(option));
  const hasLatinQuestion = /[A-Za-z]/.test(questionText);
  const hasLatinOptions = options.some(option => /[A-Za-z]/.test(option));
  if (hasLatinQuestion && hasArabicOptions) return ['True', 'False'];
  if (hasArabicQuestion && hasLatinOptions) return ['صح', 'خطأ'];
  return options;
}

function answerOptionMarkerIndex(answer: string): number {
  const value = normalizeAnswerText(answer).replace(/^[([{\s]*|[)\]}\s.,،:؛]+$/gu, '').trim();
  const markers: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, 'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3 };
  const marker = markers[value] ?? -1;
  const hasExplicitLabel = /^[\[(]?[a-dأبجد][)\].:：-]?$/u.test(value);
  return hasExplicitLabel ? marker : -1;
}

export function resolveCorrectIndex(raw: any, options: string[], type: 'mcq' | 'tf'): number {
  const answer = normalizeAnswerText(raw?.correctAnswer ?? raw?.correct_answer ?? raw?.answer ?? raw?.correctOption);
  if (answer) {
    const exactIndex = options.findIndex(option => normalizeAnswerText(option) === answer);
    if (exactIndex >= 0) return exactIndex;
    if (type === 'tf') {
      if (['صح', 'صحيح', 'true', 'yes', 'نعم'].includes(answer)) return 0;
      if (['خطأ', 'خاطئ', 'false', 'no', 'لا'].includes(answer)) return 1;
    }
    const markerIndex = answerOptionMarkerIndex(answer);
    if (markerIndex >= 0 && markerIndex < options.length) return markerIndex;
  }
  const rawIndex = raw?.correctIndex;
  const suppliedIndex = typeof rawIndex === 'number'
    ? rawIndex
    : typeof rawIndex === 'string' && /^\s*\d+\s*$/.test(rawIndex) ? Number(rawIndex.trim()) : NaN;
  if (Number.isInteger(suppliedIndex) && suppliedIndex >= 0 && suppliedIndex < options.length) return suppliedIndex;
  // Accept a one-based index when the corresponding zero-based index is out of range.
  if (Number.isInteger(suppliedIndex) && suppliedIndex >= 1 && suppliedIndex <= options.length) return suppliedIndex - 1;
  return -1;
}

export function normalizeQuestions(value: unknown, allowedTypes: AllowedQuestionType[] = ['mcq', 'tf', 'essay']): any[] {
  const container: any = value && typeof value === 'object' ? value as any : null;
  const source = Array.isArray(value)
    ? value
    : Array.isArray(container?.questions)
      ? container.questions
      : Array.isArray(container?.items)
        ? container.items
        : Array.isArray(container?.data)
          ? container.data
          : Array.isArray(container?.quiz?.questions)
            ? container.quiz.questions
            : [];
  const seen = new Set<string>();
  const questions: any[] = [];
  for (const raw of source) {
    if (!raw || typeof raw !== 'object') continue;
    const text = String((raw as any).text ?? (raw as any).question ?? (raw as any).questionText ?? (raw as any).prompt ?? '').trim();
    if (!text) continue;
    const key = text.replace(/\s+/g, ' ').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const declaredType = String((raw as any).type ?? (raw as any).questionType ?? (raw as any).kind ?? '').toLowerCase();
    const type = declaredType === 'tf' || declaredType === 'true_false' || declaredType === 'true/false'
      ? 'tf'
      : declaredType === 'essay' || declaredType === 'short_answer' || declaredType === 'open'
        ? 'essay'
        : 'mcq';
    if (!allowedTypes.includes(type)) continue;
    const rawOptions = (raw as any).options ?? (raw as any).choices ?? (raw as any).answers ?? (raw as any).choiceList;
    const parsedOptions = Array.isArray(rawOptions)
      ? rawOptions.map((option: unknown) => String(typeof option === 'object' && option !== null ? ((option as any).text ?? (option as any).label ?? '') : option ?? '').trim()).filter(Boolean)
      : [];
    const options = type === 'tf' ? normalizeTrueFalseOptions(text, parsedOptions) : parsedOptions;
    questions.push({
      number: Number.isInteger(Number((raw as any).number)) && Number((raw as any).number) > 0 ? Number((raw as any).number) : questions.length + 1,
      text,
      type,
      options: type === 'essay' ? [] : options,
      correctIndex: type === 'essay' ? -1 : resolveCorrectIndex(raw, options, type),
      correctAnswer: (raw as any).correctAnswer ?? (raw as any).correct_answer ?? (raw as any).answer ?? (raw as any).correctOption ?? '',
      explanation: (raw as any).explanation == null ? '' : String((raw as any).explanation),
    });
  }
  return questions;
}

export function validateStrictQuizPayload(value: unknown, allowedTypes: AllowedQuestionType[] = ['mcq', 'tf', 'essay'], options: { allowQuestionAnswerRepair?: boolean } = {}): { valid: boolean; questions: any[]; errors: string[] } {
  const container = value && typeof value === 'object' ? value as any : null;
  const rawQuestions = Array.isArray(container?.questions) ? container.questions : null;
  const errors: string[] = [];
  if (!rawQuestions?.length) return { valid: false, questions: [], errors: ['questions must be a non-empty array'] };
  const required = ['number', 'text', 'type', 'options', 'correctIndex', 'correctAnswer', 'explanation'];
  for (let index = 0; index < rawQuestions.length; index += 1) {
    const q = rawQuestions[index];
    if (!q || typeof q !== 'object' || Array.isArray(q)) { errors.push(`question ${index + 1} is not an object`); continue; }
    for (const key of required) {
      const repairableAnswerField = options.allowQuestionAnswerRepair && q.type !== 'essay' && (key === 'correctIndex' || key === 'correctAnswer');
      const repairableExplanation = options.allowQuestionAnswerRepair && key === 'explanation';
      if (!repairableAnswerField && !repairableExplanation && !Object.prototype.hasOwnProperty.call(q, key)) errors.push(`question ${index + 1} missing ${key}`);
    }
    if (!Number.isInteger(q.number) || q.number < 1) errors.push(`question ${index + 1} has invalid number`);
    if (typeof q.text !== 'string' || !q.text.trim()) errors.push(`question ${index + 1} has invalid text`);
    if (!allowedTypes.includes(q.type)) errors.push(`question ${index + 1} has invalid type`);
    if (!Array.isArray(q.options) || q.options.some((option: unknown) => typeof option !== 'string')) errors.push(`question ${index + 1} has invalid options`);
    if (q.type === 'essay') {
      if (Array.isArray(q.options) && q.options.length !== 0) errors.push(`question ${index + 1} essay options must be empty`);
      if (q.correctIndex !== -1) errors.push(`question ${index + 1} essay correctIndex must be -1`);
    } else if (!options.allowQuestionAnswerRepair) {
      if (!Array.isArray(q.options) || q.options.length < 2) errors.push(`question ${index + 1} needs at least two options`);
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= (Array.isArray(q.options) ? q.options.length : 0)) errors.push(`question ${index + 1} has invalid correctIndex`);
      if (typeof q.correctAnswer !== 'string' || normalizeAnswerText(q.correctAnswer) !== normalizeAnswerText(q.options?.[q.correctIndex])) errors.push(`question ${index + 1} correctAnswer does not match its option`);
    }
    // An explanation is optional in the product, and a solved sheet often has none to copy.
    // With answer repair on, a missing explanation must not invalidate the whole section.
    const explanationMissing = options.allowQuestionAnswerRepair && (q.explanation == null);
    if ((!options.allowQuestionAnswerRepair && typeof q.correctAnswer !== 'string') || (!explanationMissing && typeof q.explanation !== 'string')) errors.push(`question ${index + 1} has invalid answer/explanation`);
  }
  return { valid: errors.length === 0, questions: rawQuestions, errors };
}

export interface RepairedQuestionsResult {
  questions: any[];
  repairedCount: number;
  droppedTooFewOptions: number;
  droppedUnresolvableAnswerKey: number;
}

export function repairGeneratedQuestionsDetailed(questions: any[]): RepairedQuestionsResult {
  let repairedCount = 0;
  let droppedTooFewOptions = 0;
  let droppedUnresolvableAnswerKey = 0;
  const kept = questions.flatMap((question) => {
    if (!question?.text) return [];
    if (question.type === 'essay') return [question];
    if (!Array.isArray(question.options) || question.options.length < 2) {
      droppedTooFewOptions += 1;
      return [];
    }
    const options = question.options.map((option: unknown) => String(option ?? ''));
    const markedOptions = options
      .map((option: string, index: number) => (hasSolutionMarker(option) ? index : -1))
      .filter((index: number) => index >= 0);
    const cleanedOptions = markedOptions.length ? options.map((option: string) => stripSolutionMarkers(option)) : options;
    question = { ...question, options: cleanedOptions };

    const answerValue = question.correctAnswer ?? question.correct_answer ?? question.answer ?? question.correctOption;
    const explicitIndex = Number.isInteger(question.correctIndex) ? question.correctIndex : -1;
    const optionLetterIndex = answerOptionMarkerIndex(String(answerValue ?? ''));
    const effectiveAnswerValue = optionLetterIndex >= 0 && optionLetterIndex < question.options.length
      ? question.options[optionLetterIndex]
      : answerValue;
    const answer = normalizeAnswerText(effectiveAnswerValue);
    let correctIndex = answer
      ? question.options.findIndex((option: unknown) => normalizeAnswerText(option) === answer)
      : -1;
    if (correctIndex < 0) correctIndex = resolveCorrectIndex({ ...question, correctAnswer: answerValue }, question.options, question.type === 'tf' ? 'tf' : 'mcq');
    if ((!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= question.options.length) && markedOptions.length === 1) {
      // The sheet marked exactly one option as correct, so that marker is the answer key.
      correctIndex = markedOptions[0];
    }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= question.options.length) {
      droppedUnresolvableAnswerKey += 1;
      return [];
    }

    const correctAnswer = question.options[correctIndex];
    if (question.correctIndex !== correctIndex || question.correctAnswer !== correctAnswer) repairedCount += 1;
    return [{ ...question, correctIndex, correctAnswer }];
  });
  return { questions: kept, repairedCount, droppedTooFewOptions, droppedUnresolvableAnswerKey };
}

export function repairGeneratedQuestions(questions: any[]): any[] {
  return repairGeneratedQuestionsDetailed(questions).questions;
}

export function validateGeneratedQuestions(questions: any[]): any[] {
  return questions.filter((question) => {
    if (!question?.text || question.type === 'essay') return Boolean(question?.text);
    if (!Array.isArray(question.options) || question.options.length < 2) return false;
    if (!Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex >= question.options.length) return false;
    const answer = normalizeAnswerText(question.correctAnswer);
    const expected = normalizeAnswerText(question.options[question.correctIndex]);
    return Boolean(answer && expected && answer === expected);
  });
}

export function questionFingerprint(question: any): string {
  const raw = [question?.text, ...(Array.isArray(question?.options) ? question.options : [])]
    .map(value => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase())
    .join('|');
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index += 1) hash = Math.imul(hash ^ raw.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function applyRequestedQuestionCount(
  questions: any[],
  extractionMode: 'literal' | 'generate',
  requestedCount: number | null | undefined,
): any[] {
  // File generation is comprehensive; never discard source questions because
  // a legacy client sent a small UI count.
  if (extractionMode !== 'generate' || !requestedCount) return questions;
  return questions;
}
