/**
 * The app guide: what the robot says on each tab, and when it says it.
 *
 * Two kinds of appearance, both once:
 *  - intro: the first time a person opens a tab, a few steps on what the tab is for.
 *  - update: after that, when the tab has a feature the person has not been told about.
 *
 * To announce a feature, add an entry to the tab's `updates` list with a new, unique id.
 * People who have already seen the tab's intro get one "what is new" card for it; people who
 * have not yet seen the intro get the intro (which is written to cover the current feature set)
 * and the update is marked as told, so nobody hears the same thing twice.
 */

export interface GuideText {
  ar: string;
  en: string;
}

export interface GuideStep {
  title: GuideText;
  body: GuideText;
}

export interface GuideUpdate {
  /** Unique and permanent. Never reuse an id. */
  id: string;
  title: GuideText;
  body: GuideText;
}

export interface TabGuide {
  name: GuideText;
  steps: GuideStep[];
  updates: GuideUpdate[];
}

const t = (ar: string, en: string): GuideText => ({ ar, en });

export const TAB_GUIDES: Record<string, TabGuide> = {
  landing: {
    name: t('الرئيسية', 'Home'),
    steps: [
      { title: t('أهلاً بيك في كويز سبيس', 'Welcome to Quiz Space'), body: t('أنا المرشد بتاعك. هعرّفك كل صفحة مرة واحدة بس، وبعد كده مش هظهر إلا لو فيه جديد.', 'I am your guide. I will walk you through each page once, and after that I only show up when something new arrives.') },
      { title: t('من هنا تبدأ', 'Start here'), body: t('ابدأ اختبار جديد من الصفحة دي، أو كمّل اللي كنت شغال عليه. القايمة الجانبية والشريط تحت بياخدوك لباقي الأقسام.', 'Start a new quiz here or pick up where you stopped. The side menu and the bar at the bottom take you to everything else.') },
    ],
    updates: [],
  },
  explore: {
    name: t('استكشاف', 'Explore'),
    steps: [
      { title: t('اختبارات من ناس تانية', 'Quizzes from other people'), body: t('هنا بتلاقي اختبارات اتعملت على كويز سبيس. اسحب الكروت وشوف اللي يناسبك.', 'Quizzes made on Quiz Space show up here. Swipe through the cards and see what fits you.') },
      { title: t('شغّل أو احفظ', 'Play or save'), body: t('لو عجبك اختبار شغّله على طول، أو احفظه وارجعله بعدين من المحفوظات.', 'Play a quiz right away, or save it and come back to it later from Saved.') },
    ],
    updates: [],
  },
  categories: {
    name: t('التصنيفات', 'Categories'),
    steps: [
      { title: t('تصفح بالمادة', 'Browse by subject'), body: t('اختار التصنيف اللي تذاكره وهتشوف الاختبارات الخاصة بيه بس.', 'Pick the subject you are studying and see only its quizzes.') },
    ],
    updates: [],
  },
  create: {
    name: t('إنشاء اختبار', 'Create a quiz'),
    steps: [
      { title: t('اعمل اختبارك بنفسك', 'Make your own quiz'), body: t('اكتب موضوع أو نص، أو ارفع ملف (PDF أو صورة) والأسئلة بتتولد منه.', 'Write a topic or some text, or upload a file (PDF or image) and the questions are generated from it.') },
      { title: t('راجع قبل ما تنشر', 'Review before you publish'), body: t('بعد التوليد بتقدر تعدّل الأسئلة وتحذف وتضيف قبل ما تحفظ الاختبار.', 'After generating, you can edit, delete or add questions before you save the quiz.') },
      { title: t('عدد التوليدات', 'How many generations'), body: t('الحساب المجاني له 3 توليدات في اليوم. لو توليد فشل بيترجعلك.', 'A free account gets 3 generations a day. A generation that fails is given back to you.') },
    ],
    updates: [],
  },
  'my-quizzes': {
    name: t('اختباراتي', 'My quizzes'),
    steps: [
      { title: t('كل اختباراتك في مكان واحد', 'All your quizzes in one place'), body: t('الاختبارات اللي عملتها بتظهر هنا. شغّلها، عدّلها، أو شاركها مع غيرك.', 'The quizzes you made show up here. Play them, edit them or share them with others.') },
    ],
    updates: [],
  },
  whiteboard: {
    name: t('السبورة الذكية', 'AI Whiteboard'),
    steps: [
      { title: t('شرح بخط الإيد', 'A lesson in handwriting'), body: t('اكتب اللي عايز تفهمه والسبورة بتشرحه خطوة خطوة بخط إيد وصوت، زي مدرس قدامك.', 'Tell it what you want to understand and the board explains it step by step, in handwriting and voice, like a teacher in front of you.') },
    ],
    updates: [],
  },
  classrooms: {
    name: t('الفصول الدراسية', 'Classrooms'),
    steps: [
      { title: t('فصل لمجموعتك', 'A class for your group'), body: t('اعمل فصل أو انضم لفصل موجود. فيه شات للفصل وتحديات للطلاب.', 'Create a class or join one. Each class has its own chat and challenges for students.') },
    ],
    updates: [],
  },
  rewards: {
    name: t('الألعاب والمكافآت', 'Games and rewards'),
    steps: [
      { title: t('ركن الألعاب', 'The games corner'), body: t('هنا بتلعب وتكسب عملات ونقاط. كل لعبة ليها غرفة.', 'Play here and earn coins and points. Every game has its own room.') },
      { title: t('هدية كل يوم', 'A gift every day'), body: t('صندوق المفاجآت اليومي بتفتحه مرة في اليوم، وعجلة الحظ بتلفها مرة في اليوم كمان.', 'You open the daily mystery chest once a day, and you spin the wheel once a day too.') },
      { title: t('ألعاب للمخ', 'Games for your brain'), body: t('كلمة السر ولعبة الذاكرة وغيرهم. ولما تخلص تشوف ترتيبك في المتصدرين.', 'Secret word, memory and more. When you are done, check your rank on the leaderboard.') },
    ],
    updates: [],
  },
  community: {
    name: t('المجتمع', 'Community'),
    steps: [
      { title: t('ناس بتذاكر زيك', 'People studying like you'), body: t('شوف اللي بينشره غيرك وتفاعل معاهم.', 'See what others post and join in.') },
    ],
    updates: [],
  },
  leaderboard: {
    name: t('لوحة المتصدرين', 'Leaderboard'),
    steps: [
      { title: t('ترتيبك', 'Your rank'), body: t('هنا بتشوف مين في المقدمة وترتيبك بينهم. حل أكتر وهتطلع.', 'See who is in front and where you stand. Solve more and you climb.') },
    ],
    updates: [],
  },
  achievements: {
    name: t('سجل الإنجازات', 'Achievements'),
    steps: [
      { title: t('شاراتك ومستواك', 'Your badges and level'), body: t('الشارات اللي كسبتها بتتجمع هنا. كل 500 نقطة خبرة بتفتحلك مستوى جديد.', 'The badges you earn collect here. Every 500 XP opens a new level.') },
    ],
    updates: [],
  },
  store: {
    name: t('المتجر', 'Store'),
    steps: [
      { title: t('خصص شكلك', 'Style your profile'), body: t('اشتري إطارات وتخصيصات لملفك واختباراتك بالعملات اللي كسبتها.', 'Spend the coins you earned on frames and extras for your profile and quizzes.') },
    ],
    updates: [],
  },
  profile: {
    name: t('الملف الشخصي', 'Profile'),
    steps: [
      { title: t('ده ملفك', 'This is your profile'), body: t('بياناتك واختباراتك وإنجازاتك في مكان واحد. اضغط على صورتك وشوف بطاقتك.', 'Your details, quizzes and achievements in one place. Tap your photo to see your card.') },
    ],
    updates: [],
  },
  bookmarks: {
    name: t('المحفوظات', 'Saved'),
    steps: [
      { title: t('اللي حفظته', 'What you saved'), body: t('أي اختبار حفظته من الاستكشاف بتلاقيه هنا.', 'Any quiz you saved from Explore is here.') },
    ],
    updates: [],
  },
  analytics: {
    name: t('لوحة التحليلات', 'Analytics'),
    steps: [
      { title: t('أداؤك بالأرقام', 'Your performance in numbers'), body: t('شوف نتايجك وتطورك مع الوقت وعرف نقاط ضعفك.', 'See your results and progress over time and spot your weak points.') },
    ],
    updates: [],
  },
};

export type GuideMode = { kind: 'intro'; steps: GuideStep[] } | { kind: 'update'; updates: GuideUpdate[] };

export interface GuideState {
  /** Tabs whose intro has been shown. */
  intro: string[];
  /** Update ids that have been shown. */
  updates: string[];
}

export const EMPTY_GUIDE_STATE: GuideState = { intro: [], updates: [] };

export function guideStorageKey(userId: string | null | undefined): string {
  return `quizspace_app_guide:${userId || 'guest'}`;
}

export function readGuideState(storage: Pick<Storage, 'getItem'>, userId: string | null | undefined): GuideState {
  try {
    const raw = storage.getItem(guideStorageKey(userId));
    if (!raw) return { intro: [], updates: [] };
    const parsed = JSON.parse(raw) as Partial<GuideState>;
    return {
      intro: Array.isArray(parsed.intro) ? parsed.intro.filter((x): x is string => typeof x === 'string') : [],
      updates: Array.isArray(parsed.updates) ? parsed.updates.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return { intro: [], updates: [] };
  }
}

export function writeGuideState(storage: Pick<Storage, 'setItem'>, userId: string | null | undefined, state: GuideState): void {
  try {
    storage.setItem(guideStorageKey(userId), JSON.stringify(state));
  } catch {
    // Storage can be full or blocked. The guide then simply may appear again; it never breaks the page.
  }
}

/** What, if anything, the robot should say on this tab right now. */
export function decideGuide(tab: string, state: GuideState, guides: Record<string, TabGuide> = TAB_GUIDES): GuideMode | null {
  const guide = guides[tab];
  if (!guide) return null;
  if (!state.intro.includes(tab)) return { kind: 'intro', steps: guide.steps };
  const unseen = guide.updates.filter((u) => !state.updates.includes(u.id));
  return unseen.length ? { kind: 'update', updates: unseen } : null;
}

/** Record that the robot has said what decideGuide returned, so it never says it again. */
export function markGuideShown(tab: string, mode: GuideMode, state: GuideState, guides: Record<string, TabGuide> = TAB_GUIDES): GuideState {
  const intro = state.intro.includes(tab) ? state.intro : [...state.intro, tab];
  const toMark = mode.kind === 'update' ? mode.updates.map((u) => u.id) : (guides[tab]?.updates ?? []).map((u) => u.id);
  const updates = Array.from(new Set([...state.updates, ...toMark]));
  return { intro, updates };
}
