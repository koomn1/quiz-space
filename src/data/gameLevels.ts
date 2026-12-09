/**
 * The level table — the one place a level lives.
 *
 * A new level is a row: topic, palette, art and the Monday it goes live. The
 * engine reads this list, so nothing else in the app has to change when a week
 * is added. Levels unlock by `releaseWeek`, so a row dated next Monday stays
 * hidden until that Monday arrives.
 */

export interface LevelPalette {
  /** Wash at the top of the card, over the art. */
  top: string;
  /** Wash at the bottom of the card. */
  bottom: string;
  /** Accent for the small letter dots. */
  dots: string;
  /** The three drifting shape colours. */
  blobs: [string, string, string];
}

export interface LevelTheme {
  id: string;
  name: string;
  palette: LevelPalette;
  /** Designed background under /levels/. Null means the gradient field alone. */
  background: string | null;
  /** Monday this topic goes live, YYYY-MM-DD. Levels unlock in this order. */
  releaseWeek: string;
  /** Word-search content. Absent on games that do not use words. */
  words?: string[];
  secrets?: string[];
}

export const SECRET_WORD_THEMES: LevelTheme[] = [
  {
    id: 'fruits',
    name: 'فواكه',
    words: [
      'تفاح',
      'موز',
      'عنب',
      'مانجو',
      'بطيخ',
      'كيوي',
      'رمان',
      'خوخ',
      'برتقال',
      'ليمون',
      'مشمش',
      'تين',
      'جوافة',
      'أناناس',
      'كرز',
      'تمر',
      'جوز',
      'شمام',
      'برقوق',
      'أفوكادو',
    ],
    secrets: ['فراولة', 'يوسفي', 'توت'],
    palette: { top: 'rgba(238,131,97,0.34)', bottom: 'rgba(251,223,199,0.16)', dots: 'rgba(238,131,97,0.5)', blobs: ['#EE8361', '#FFB020', '#FBDFC7'] },
    background: '/levels/fruits.webp',
    releaseWeek: '2026-11-02',
  },
  {
    id: 'animals',
    name: 'حيوانات',
    words: [
      'أسد',
      'نمر',
      'فيل',
      'قرد',
      'زرافة',
      'تمساح',
      'غزال',
      'أرنب',
      'حصان',
      'دلفين',
      'ببغاء',
      'نعامة',
      'ثعبان',
      'خروف',
      'كلب',
      'بطة',
      'ثور',
      'جمل',
      'ضفدع',
      'بطريق',
      'نملة',
      'نحلة',
      'صقر',
      'بومة',
      'حمار',
      'ديك',
    ],
    secrets: ['ضبع', 'فهد', 'سلحفاة'],
    palette: { top: 'rgba(122,196,140,0.30)', bottom: 'rgba(42,195,187,0.18)', dots: 'rgba(122,196,140,0.45)', blobs: ['#7AC48C', '#2AC3BB', '#FBDFC7'] },
    background: '/levels/animals.webp',
    releaseWeek: '2026-11-09',
  },
  {
    id: 'countries',
    name: 'بلدان عربية',
    words: [
      'مصر',
      'ليبيا',
      'تونس',
      'سوريا',
      'لبنان',
      'عمان',
      'قطر',
      'كويت',
      'بحرين',
      'يمن',
      'سودان',
      'مغرب',
      'جزائر',
      'عراق',
      'إمارات',
      'صومال',
      'جيبوتي',
      'قدس',
    ],
    secrets: ['أردن', 'فلسطين', 'موريتانيا'],
    palette: { top: 'rgba(42,195,187,0.34)', bottom: 'rgba(0,116,114,0.26)', dots: 'rgba(42,195,187,0.45)', blobs: ['#2AC3BB', '#007472', '#FBDFC7'] },
    background: '/levels/countries.webp',
    releaseWeek: '2026-11-16',
  },
  {
    id: 'science',
    name: 'علوم',
    words: [
      'ذرة',
      'خلية',
      'طاقة',
      'كيمياء',
      'تجربة',
      'كوكب',
      'نجم',
      'مجرة',
      'ضوء',
      'حرارة',
      'أكسجين',
      'معمل',
      'جزيء',
      'فيزياء',
      'عدسة',
      'نواة',
      'ضغط',
      'مختبر',
      'أحماض',
      'تبخر',
    ],
    secrets: ['جاذبية', 'مغناطيس', 'تلسكوب'],
    palette: { top: 'rgba(96,165,210,0.32)', bottom: 'rgba(42,195,187,0.20)', dots: 'rgba(96,165,210,0.45)', blobs: ['#60A5D2', '#2AC3BB', '#FBDFC7'] },
    background: '/levels/science.webp',
    releaseWeek: '2026-11-23',
  },
  {
    id: 'arabic',
    name: 'لغة عربية',
    words: [
      'حرف',
      'كلمة',
      'جملة',
      'قصيدة',
      'بلاغة',
      'نحو',
      'معجم',
      'خطاب',
      'رواية',
      'شاعر',
      'قافية',
      'إعراب',
      'مجاز',
      'نثر',
      'أسلوب',
      'خيال',
      'وزن',
      'صرف',
      'إملاء',
      'مثل',
    ],
    secrets: ['تشبيه', 'استعارة', 'مفعول'],
    palette: { top: 'rgba(232,190,110,0.32)', bottom: 'rgba(238,131,97,0.18)', dots: 'rgba(232,190,110,0.45)', blobs: ['#E8BE6E', '#EE8361', '#FBDFC7'] },
    background: '/levels/arabic.webp',
    releaseWeek: '2026-11-30',
  },
  {
    id: 'space',
    name: 'فضاء',
    words: [
      'نجم',
      'قمر',
      'شمس',
      'مدار',
      'صاروخ',
      'كوكب',
      'مجره',
      'تلسكوب',
      'مجرة',
      'شهاب',
      'قاعدة',
      'خسوف',
    ],
    secrets: ['جاذبية', 'نيازك', 'أقمار'],
    palette: { top: 'rgba(120,140,220,0.30)', bottom: 'rgba(42,195,187,0.20)', dots: 'rgba(120,140,220,0.45)', blobs: ['#5A6FC4', '#2AC3BB', '#FBDFC7'] },
    background: '/levels/space.webp',
    releaseWeek: '2026-12-14',
  },
]

/** The memory board's own themes, one row per art set. */
export const COSMIC_THEMES: LevelTheme[] = [
  {
    id: 'cosmic',
    name: 'الذاكرة الكونية',
    palette: { top: 'rgba(42,195,187,0.42)', bottom: 'rgba(238,131,97,0.30)', dots: 'rgba(42,195,187,0.45)', blobs: ['#2AC3BB', '#EE8361', '#FBDFC7'] },
    background: '/levels/cosmic.webp',
    releaseWeek: '2026-11-02',
  },
]

/** Today as YYYY-MM-DD in the player's local time. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Themes whose Monday has arrived, oldest first. */
export function themesReleasedBy(themes: LevelTheme[], today: string = todayIso()): LevelTheme[] {
  return themes.filter((t) => t.releaseWeek <= today).sort((a, b) => a.releaseWeek.localeCompare(b.releaseWeek));
}

/** The theme a level runs on. Levels cycle through everything released so far. */
export function themeForLevel(themes: LevelTheme[], levelIndex: number, today: string = todayIso()): LevelTheme {
  const released = themesReleasedBy(themes, today);
  const pool = released.length ? released : themes;
  return pool[Math.abs(levelIndex) % pool.length];
}

export function themeById(themes: LevelTheme[], id: string): LevelTheme | undefined {
  return themes.find((t) => t.id === id);
}

/** Designed art for the games that are not level-based, so swapping art is a data change. */
export interface GameArt {
  /** Designed background under /levels/. Null keeps the gradient alone. */
  art: string | null;
  /** Optional portrait crop for narrow screens, where a wide image zooms into a corner. */
  artNarrow?: string | null;
  /** The instant-paint gradient under the art. */
  gradient: string;
}

export const GAME_ART: Record<'wheel' | 'arcade' | 'chest', GameArt> = {
  wheel: { art: '/levels/space.webp', gradient: 'linear-gradient(158deg, #10514f 0%, #0a2f2d 46%, #1c1512 100%)' },
  arcade: { art: '/levels/cosmic.webp', artNarrow: '/levels/cosmic-portrait.webp', gradient: 'linear-gradient(160deg, #0f5f5b 0%, #0a2f2d 48%, #061d1d 100%)' },
  chest: { art: '/levels/arabic.webp', gradient: 'linear-gradient(160deg, #0a3a38 0%, #061d1d 60%, #031717 100%)' },
};
