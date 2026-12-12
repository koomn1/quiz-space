const ARABIC_MARKS = /[\u064B-\u065F\u0670\u0640]/gu;
const ARABIC_ALEF = /[أإآٱ]/gu;
const ARABIC_YA = /[ىئ]/gu;
const DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

// Arabic script has no capitalization. These common proper names and geographic labels are checked
// as whole normalized phrases; Latin names are found from internal capitals below.
const ARABIC_ENTITY_TERMS = [
  'أسوان', 'النيل', 'نهر النيل', 'بحيرة ناصر', 'ناصر', 'بحيرة النوبة', 'النوبة', 'السودان', 'مصر',
  'الخليج العربي', 'الخليج الفارسي', 'الخليج', 'خليج', 'البحر الأحمر', 'البحر المتوسط', 'البحر الميت',
  'بحر قزوين', 'نهر الفرات', 'نهر دجلة', 'نهر الكونغو', 'نهر الأمازون', 'النيل الأزرق', 'النيل الأبيض',
  'القاهرة', 'الإسكندرية', 'الخرطوم', 'أفريقيا', 'آسيا', 'أوروبا', 'أمريكا', 'أستراليا', 'الشرق الأوسط',
  'شمال أفريقيا', 'جنوب أفريقيا', 'شرق أفريقيا', 'غرب أفريقيا', 'شرق آسيا', 'جنوب آسيا', 'وسط آسيا',
  'القرن الأفريقي', 'البحر العربي', 'المحيط الأطلسي', 'المحيط الهادئ', 'المحيط الهندي',
  'المحيط المتجمد الشمالي', 'المحيط المتجمد الجنوبي', 'قناة السويس', 'سيناء', 'الصحراء الكبرى',
  'جبال الألب', 'جبال الهيمالايا', 'الهيمالايا', 'جبل إيفرست', 'إيفرست', 'البرازيل', 'الصين', 'الهند',
  'الولايات المتحدة', 'المملكة المتحدة', 'فرنسا', 'روسيا', 'اليابان', 'إندونيسيا', 'اليمن', 'إثيوبيا',
  'أوغندا', 'تنزانيا', 'جنوب السودان', 'إسرائيل', 'فلسطين', 'العراق', 'تركيا', 'ليبيا', 'تونس',
  'الجزائر', 'المغرب', 'موريتانيا', 'تشاد', 'السنغال', 'نيجيريا', 'غانا', 'كينيا', 'الصومال',
  'أرض الصومال', 'إريتريا', 'جوبا', 'بحيرة فيكتوريا', 'بحيرة تانا', 'سد النهضة', 'السد العالي',
  'سد أسوان', 'شبه الجزيرة العربية', 'شبه جزيرة سيناء', 'بحر الشمال', 'بحر البلطيق',
  'بحر الصين الجنوبي', 'بحر الصين الشرقي', 'بحر اليابان', 'خليج عدن', 'خليج عمان', 'خليج العقبة',
  'خليج السويس', 'خليج المكسيك', 'خليج البنغال', 'خليج غينيا', 'خليج كاليفورنيا', 'مدغشقر',
  'جرينلاند', 'أيسلندا', 'أيرلندا', 'بريطانيا', 'الأنديز', 'جبال روكي', 'جبال أطلس', 'جبال الأطلس',
  'الأطلس', 'نهر المسيسيبي', 'نهر الدانوب', 'نهر الغانج', 'نهر السند', 'بحيرة بايكال',
  'بحيرة سوبيريور', 'الأمم المتحدة', 'الاتحاد الأوروبي', 'منظمة الصحة العالمية', 'البنك الدولي',
  'اليونسكو', 'جامعة الدول العربية', 'منظمة التجارة العالمية',
];
const MONTHS = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october',
  'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
  'يناير', 'فبراير', 'مارس', 'أبريل', 'ابريل', 'مايو', 'يونيو', 'يونيه', 'يوليو', 'يوليه', 'أغسطس',
  'اغسطس', 'سبتمبر', 'أكتوبر', 'اكتوبر', 'نوفمبر', 'ديسمبر',
]);
const COMMON_CAPITALIZED = new Set([
  'A', 'An', 'The', 'This', 'That', 'These', 'Those', 'What', 'Which', 'Who', 'When', 'Where', 'Why', 'How',
  'Is', 'Are', 'Was', 'Were', 'Do', 'Does', 'Did', 'In', 'On', 'At', 'By', 'For', 'From', 'To', 'Of', 'And',
  'Or', 'But', 'As', 'If', 'It', 'Its', 'He', 'She', 'They', 'We', 'I', 'True', 'False', 'Question', 'Answer',
  'Explanation', 'Option', 'None', 'All', 'Correct', 'Choose', 'Select', 'According', 'Based', 'Which',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December', 'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec',
]);

export function normalizeGroundingText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[٠-٩۰-۹]/gu, digit => DIGIT_MAP[digit] || digit)
    .replace(ARABIC_MARKS, '')
    .replace(ARABIC_ALEF, 'ا')
    .replace(ARABIC_YA, 'ي')
    .replace(/[ؤ]/gu, 'و')
    .toLocaleLowerCase()
    .replace(/[٪]/gu, '%')
    .replace(/[‐‑‒–—]/gu, '-')
    .replace(/\s+/gu, ' ')
    .trim();
}

function tokens(value: string): string[] {
  return value.match(/[\p{L}\p{N}%³²]+(?:[-'][\p{L}\p{N}]+)*/gu) || [];
}

function numberTokens(value: string): string[] {
  return value.match(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*(?:\s*%)?(?![\p{L}\p{N}])/gu) || [];
}

function numberCore(value: string): string {
  return value.replace(/\s*%$/u, '').replace(/,/gu, '.');
}

function phraseInSource(sourceTokens: string[], phrase: string): boolean {
  const wanted = tokens(phrase);
  if (!wanted.length) return false;
  for (let i = 0; i <= sourceTokens.length - wanted.length; i += 1) {
    if (wanted.every((token, offset) => sourceTokens[i + offset] === token)) return true;
  }
  return false;
}

function entitiesIn(value: string): string[] {
  const normalized = normalizeGroundingText(value);
  const entities: string[] = [];
  for (const candidate of ARABIC_ENTITY_TERMS) {
    const term = normalizeGroundingText(candidate);
    if (phraseInSource(tokens(normalized), term)) entities.push(term);
  }
  const valueTokens = tokens(normalized);
  const capitalized = value.match(/\b[A-Z][a-z]+(?:['’-][A-Z]?[a-z]+)*/gu) || [];
  for (const word of capitalized) {
    if (COMMON_CAPITALIZED.has(word)) continue;
    const position = value.indexOf(word);
    const before = value.slice(0, position).trimEnd();
    const entity = normalizeGroundingText(word);
    // Sentence- and option-initial title case is ambiguous; treat it as an entity only if it is in
    // the explicit place-name catalog or follows a named-entity cue. Internal capitalized words pass.
    const catalogued = ARABIC_ENTITY_TERMS.map(normalizeGroundingText).includes(entity);
    const afterCue = /(?:city|river|lake|sea|gulf|mountain|country|province|state|island|strait|canal|dam|mount|desert|ocean|bay|peninsula|capital|مدينة|نهر|بحيرة|بحر|خليج|جبل|دولة|بلد|محافظة|ولاية|جزيرة|مضيق|قناة|سد|صحراء|محيط|عاصمة)\s+$/iu.test(before);
    if ((!before || /[.!?؟;:\n]\s*$/u.test(before) || /(?:^|\s)[A-D][.)]\s*$/u.test(before)) && !catalogued && !afterCue) continue;
    if (MONTHS.has(entity)) {
      const monthAt = valueTokens.indexOf(entity);
      const precedingNumber = monthAt > 0 && /^\d+$/u.test(valueTokens[monthAt - 1]);
      const followingNumber = monthAt >= 0 && /^\d{4}$/u.test(valueTokens[monthAt + 1] || '');
      if (precedingNumber || followingNumber) continue;
    }
    entities.push(entity);
  }
  return [...new Set(entities)];
}

function termsInField(value: unknown): string[] {
  const normalized = normalizeGroundingText(value);
  const terms = numberTokens(normalized).map(numberCore);
  const valueTokens = tokens(normalized);
  for (const token of valueTokens) if (MONTHS.has(token)) terms.push(token);
  terms.push(...entitiesIn(String(value ?? '')));
  // Check measurement/rate labels as well as their numeric value, so an unsupported percentage
  // cannot pass just because its base number appears elsewhere in the source.
  const measured = normalized.match(/\d+(?:[.,]\d+)*(?:\s*%|\s+(?:percent(?:age)?|per\s+cent|kilometers?|kilometres?|km|meters?|metres?|m|billion|billions|million|millions|cubic|km3|m3|km²|m²|feet|foot|ft|degrees?|°c|°f|tons?|tonnes?|kg|g|liters?|litres?|كيلومتر(?:ات|ا|ًا)?|كم|متر(?:ات|ا|ًا)?|مليارات?|ملايين?|متر\s+مكعب(?:ا|ًا)?))/gu) || [];
  for (const match of measured) {
    const unit = match.replace(/^\d+(?:[.,]\d+)*/u, '').trim();
    if (unit) terms.push(normalizeGroundingText(unit));
  }
  return [...new Set(terms.filter(Boolean))];
}

export type GroundingDrop = { index: number; token: string };

/** Filter questions on exact source support for each number/date/entity, with Unicode normalization. */
export function filterGroundedQuestions<T extends Record<string, any>>(
  questions: T[],
  transcript: string,
): { questions: T[]; dropped: GroundingDrop[] } {
  const source = normalizeGroundingText(transcript);
  const sourceTokens = tokens(source);
  const sourceNumbers = numberTokens(source).map(numberCore);
  const kept: T[] = [];
  const dropped: GroundingDrop[] = [];
  questions.forEach((question, index) => {
    const fields = [question?.text, ...(Array.isArray(question?.options) ? question.options : []), question?.correctAnswer, question?.explanation];
    const unsupported = [...new Set(fields.flatMap(termsInField).filter(term => {
      if (/^\d/u.test(term)) return !sourceNumbers.includes(term);
      return !phraseInSource(sourceTokens, term);
    }))];
    if (unsupported.length) {
      for (const token of unsupported) dropped.push({ index: index + 1, token });
    } else {
      kept.push(question);
    }
  });
  return { questions: kept, dropped };
}

export interface EmptyGenerationCoverage {
  sectionCount: number;
  sectionsProcessed: number;
  sectionsFailed: number;
  questionsProposed: number;
  droppedByReason: {
    tooFewOptions: number;
    unresolvableAnswerKey: number;
    unsupportedGrounding: number;
    duplicates: number;
  };
}

/**
 * The empty-generation 502 used to be one sentence with no numbers, so a reader could not tell
 * whether the model returned nothing, the grounding guard dropped everything, or every section
 * failed. This turns the pipeline's own counters into one plain Arabic sentence plus a machine
 * reason, so the next failure explains itself.
 */
export function describeEmptyGeneration(coverage: EmptyGenerationCoverage): { reason: string; sentence: string } {
  const { sectionCount, sectionsFailed, questionsProposed, droppedByReason } = coverage;
  const parts = sectionCount === 1 ? 'جزء واحد' : `${sectionCount} أجزاء`;
  if (!sectionCount) {
    return {
      reason: 'no_sections',
      sentence: 'لم نجد في الملف أجزاء قابلة للتحليل، فلم تُرسل أي أسئلة إلى النموذج.',
    };
  }
  if (sectionsFailed === sectionCount) {
    return {
      reason: 'sections_failed',
      sentence: `قسّمنا الملف إلى ${parts} وحاولنا كل جزء مرتين، وفشل تحليل كل الأجزاء.`,
    };
  }
  if (!questionsProposed) {
    return {
      reason: 'model_returned_nothing',
      sentence: `قسّمنا الملف إلى ${parts} وطلبنا الأسئلة منها، فلم يُرجع النموذج أي سؤال.`,
    };
  }
  const reasons: string[] = [];
  if (droppedByReason.unsupportedGrounding) reasons.push(`${droppedByReason.unsupportedGrounding} لأن أرقامها أو أسماءها غير موجودة في نص الملف`);
  if (droppedByReason.unresolvableAnswerKey) reasons.push(`${droppedByReason.unresolvableAnswerKey} لأن مفتاح الإجابة لا يطابق أي خيار`);
  if (droppedByReason.tooFewOptions) reasons.push(`${droppedByReason.tooFewOptions} لأن خياراتها أقل من خيارين`);
  if (droppedByReason.duplicates) reasons.push(`${droppedByReason.duplicates} لأنها مكررة`);
  const failed = sectionsFailed ? ` وفشل تحليل ${sectionsFailed} من ${sectionCount}.` : '';
  const list = reasons.length ? `واستُبعدت كلها: ${reasons.join('، ')}.` : 'واستُبعدت كلها.';
  return {
    reason: sectionsFailed === sectionCount ? 'sections_failed' : 'all_dropped',
    sentence: `اقترح النموذج ${questionsProposed} سؤالًا من ${parts}، ${list}${failed}`,
  };
}
