/**
 * The one list of quiz categories.
 *
 * A quiz carries exactly one category, and it has to be a subject a student
 * would actually look for - not a channel ("Cosmo AI"), a provider, or a
 * lecturer's file name. The classifier may only answer with a value from this
 * list; anything else is treated as "could not tell" and the quiz stays عام.
 *
 * Labels are Arabic because the site is Arabic-first and the same string is
 * the stored value, the explore chip, and the mock-exam subject. The English
 * side is display-only, in src/lib/quizCategories.ts.
 */
export const GENERAL_CATEGORY = 'عام';

export const QUIZ_CATEGORIES = [
  'الرياضيات',
  'الفيزياء والفلك',
  'الكيمياء',
  'الأحياء',
  'الطب والصحة',
  'الهندسة',
  'الحاسوب والبرمجة',
  'الذكاء الاصطناعي والبيانات',
  'اللغة العربية والأدب',
  'اللغات الأجنبية',
  'التاريخ والجغرافيا',
  'العلوم الاجتماعية والفلسفة',
  'القانون وحقوق الإنسان',
  'الاقتصاد وإدارة الأعمال',
  'العلوم الشرعية والقيم',
  'الفنون والتصميم',
] as const;

export type QuizCategory = (typeof QUIZ_CATEGORIES)[number];

/** Values that were stored before the taxonomy existed, mapped to where they belong. */
const LEGACY_CATEGORY_ALIASES: Record<string, QuizCategory> = {
  'برمجة وتقنية': 'الحاسوب والبرمجة',
  'برمجة': 'الحاسوب والبرمجة',
  'ذكاء اصطناعي': 'الذكاء الاصطناعي والبيانات',
  'Meat Control': 'الطب والصحة',
  'veterinary': 'الطب والصحة',
};

/** Arabic text arrives with and without diacritics and with stray spacing; compare on the skeleton. */
function skeleton(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
}

const CATEGORY_BY_SKELETON = new Map<string, QuizCategory>(
  QUIZ_CATEGORIES.map(category => [skeleton(category), category]),
);

const ALIAS_BY_SKELETON = new Map<string, QuizCategory>(
  Object.entries(LEGACY_CATEGORY_ALIASES).map(([from, to]) => [skeleton(from), to]),
);

/**
 * The category the classifier meant, or null when it is not one we can file.
 * Null is the honest answer for "عام" too: the caller decides what to store,
 * so a quiz the model could not place is never recorded as if it had been.
 */
export function normalizeCategory(raw: unknown): QuizCategory | null {
  if (typeof raw !== 'string') return null;
  const key = skeleton(raw);
  if (!key) return null;
  const direct = CATEGORY_BY_SKELETON.get(key);
  if (direct) return direct;
  const alias = ALIAS_BY_SKELETON.get(key);
  if (alias) return alias;
  // "التصنيف: الرياضيات" and similar wrappers from a chatty model.
  for (const [candidate, category] of CATEGORY_BY_SKELETON) {
    if (key === candidate || key.endsWith(` ${candidate}`) || key.startsWith(`${candidate} `)) return category;
  }
  return null;
}

/** True when a stored category is a real subject (not the unclassified placeholder). */
export function isRealCategory(raw: unknown): boolean {
  return normalizeCategory(raw) !== null;
}

/**
 * Tags are for finding, so they must stay short, stable and readable. A tag
 * equal to the category adds nothing, and an essay of a tag is a paragraph in
 * a chip, so both are dropped rather than trimmed into nonsense.
 */
export function sanitizeTags(raw: unknown, category: string | null = null, max = 4): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,،\n]/) : [];
  const categoryKey = category ? skeleton(category) : '';
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const tag = item.replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 30);
    if (tag.length < 2) continue;
    if (tag.split(' ').length > 3) continue;
    const key = skeleton(tag);
    if (!key || seen.has(key) || key === categoryKey) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

/** The instruction block every classification prompt shares, so the list has one home. */
export function taxonomyInstruction(): string {
  return [
    'التصنيفات المتاحة (اختر واحداً فقط، بنفس النص حرفياً):',
    ...QUIZ_CATEGORIES.map(category => `- ${category}`),
    `- ${GENERAL_CATEGORY} (فقط عندما لا يكفي العنوان والوصف والأسئلة لتحديد مجال دراسي واحد)`,
  ].join('\n');
}
