/**
 * Drawn diagrams for the board.
 *
 * The board used to stamp OpenMoji stickers: a phone icon floating in the middle of the text, a
 * plug off to one side, nothing drawn by the teacher. A lesson board should look drawn. Every
 * illustration here is built from the same primitives the model draws with (line, polyline,
 * circle, rectangle, arc) in a 100x100 box, and the player strokes each part with the same pen
 * motion it uses for handwriting.
 */
export type Prim =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { k: 'poly'; pts: [number, number][]; close?: boolean }
  | { k: 'circle'; cx: number; cy: number; r: number }
  | { k: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { k: 'arc'; cx: number; cy: number; r: number; a0: number; a1: number };

export interface Glyph { parts: Prim[] }

const line = (x1: number, y1: number, x2: number, y2: number): Prim => ({ k: 'line', x1, y1, x2, y2 });
const poly = (pts: [number, number][], close = false): Prim => ({ k: 'poly', pts, close });
const circle = (cx: number, cy: number, r: number): Prim => ({ k: 'circle', cx, cy, r });
const rect = (x: number, y: number, w: number, h: number, rx = 0): Prim => ({ k: 'rect', x, y, w, h, rx });
const arc = (cx: number, cy: number, r: number, a0: number, a1: number): Prim => ({ k: 'arc', cx, cy, r, a0, a1 });

const GLYPHS: Record<string, Glyph> = {
  /** A device: phone or tablet. */
  phone: {
    parts: [
      rect(30, 8, 40, 84, 8),
      line(44, 18, 56, 18),
      circle(50, 82, 3),
    ],
  },
  plug: {
    parts: [
      poly([[36, 10], [36, 30]]),
      poly([[64, 10], [64, 30]]),
      rect(28, 30, 44, 26, 6),
      poly([[50, 56], [50, 74]]),
      arc(50, 74, 14, 180, 0),
    ],
  },
  bulb: {
    parts: [
      circle(50, 38, 22),
      poly([[43, 60], [43, 72]]),
      poly([[57, 60], [57, 72]]),
      poly([[43, 72], [57, 72]]),
      poly([[50, 16], [50, 60]]),
      poly([[40, 28], [50, 40], [60, 28]]),
      line(50, 72, 50, 86),
    ],
  },
  battery: {
    parts: [
      rect(10, 32, 70, 36, 6),
      rect(80, 42, 8, 16, 2),
      poly([[30, 50], [44, 50]]),
      poly([[37, 43], [37, 57]]),
      poly([[58, 50], [70, 50]]),
    ],
  },
  magnet: {
    parts: [
      poly([[22, 78], [22, 42]]),
      arc(50, 42, 28, 180, 0),
      poly([[78, 42], [78, 78]]),
      rect(14, 78, 16, 14, 2),
      rect(70, 78, 16, 14, 2),
    ],
  },
  resistor: {
    parts: [
      line(6, 50, 24, 50),
      poly([[24, 50], [30, 34], [38, 66], [46, 34], [54, 66], [62, 34], [70, 50]]),
      line(70, 50, 94, 50),
    ],
  },
  book: {
    parts: [
      poly([[50, 24], [16, 16], [16, 80], [50, 88]], true),
      poly([[50, 24], [84, 16], [84, 80], [50, 88]]),
      line(50, 24, 50, 88),
      line(26, 34, 42, 38),
      line(26, 46, 42, 50),
    ],
  },
  clock: {
    parts: [circle(50, 50, 34), line(50, 50, 50, 28), line(50, 50, 66, 58)],
  },
  drop: {
    parts: [poly([[50, 12], [72, 44], [76, 60], [62, 82], [38, 82], [24, 60], [28, 44]], true)],
  },
  sun: {
    parts: [
      circle(50, 50, 20),
      line(50, 8, 50, 18), line(50, 82, 50, 92),
      line(8, 50, 18, 50), line(82, 50, 92, 50),
      line(20, 20, 27, 27), line(73, 73, 80, 80),
      line(80, 20, 73, 27), line(27, 73, 20, 80),
    ],
  },
  cloud: {
    parts: [arc(36, 56, 18, 180, 20), arc(58, 52, 20, 200, 350), arc(50, 66, 24, 350, 150), line(20, 74, 76, 74)],
  },
  tree: {
    parts: [
      line(50, 92, 50, 54),
      poly([[50, 54], [32, 66]]),
      poly([[50, 62], [68, 72]]),
      circle(50, 36, 24),
    ],
  },
  flask: {
    parts: [
      poly([[42, 10], [42, 34], [22, 82], [78, 82], [58, 34], [58, 10]]),
      line(36, 10, 64, 10),
      line(30, 62, 70, 62),
    ],
  },
  ruler: {
    parts: [
      rect(10, 36, 80, 28, 3),
      line(24, 36, 24, 50), line(38, 36, 38, 46), line(52, 36, 52, 50), line(66, 36, 66, 46), line(80, 36, 80, 50),
    ],
  },
  laptop: {
    parts: [rect(22, 18, 56, 40, 4), poly([[10, 74], [90, 74], [80, 60], [20, 60]], true)],
  },
  person: {
    parts: [circle(50, 28, 14), poly([[50, 44], [50, 70]]), poly([[28, 54], [50, 50], [72, 54]]), poly([[50, 70], [34, 92]]), poly([[50, 70], [66, 92]])],
  },
  house: {
    parts: [poly([[50, 14], [88, 44]]), poly([[50, 14], [12, 44]]), rect(22, 44, 56, 42, 2), rect(42, 62, 16, 24, 1)],
  },
  car: {
    parts: [poly([[14, 64], [24, 40], [70, 40], [86, 64]], true), rect(14, 64, 72, 12, 3), circle(30, 80, 8), circle(70, 80, 8)],
  },
  gear: {
    parts: [circle(50, 50, 22), circle(50, 50, 8), line(50, 12, 50, 28), line(50, 72, 50, 88), line(12, 50, 28, 50), line(72, 50, 88, 50), line(24, 24, 35, 35), line(65, 65, 76, 76), line(76, 24, 65, 35), line(35, 65, 24, 76)],
  },
  check: { parts: [poly([[18, 54], [42, 78], [84, 24]])] },
  cross: { parts: [line(22, 22, 78, 78), line(78, 22, 22, 78)] },
  question: { parts: [arc(50, 36, 20, 200, 20), poly([[50, 56], [50, 68]]), circle(50, 82, 4)] },
  wave: { parts: [arc(34, 50, 20, 300, 60), arc(34, 50, 34, 300, 60), arc(34, 50, 48, 300, 60)] },
  star: { parts: [poly([[50, 10], [61, 38], [90, 40], [68, 60], [75, 88], [50, 72], [25, 88], [32, 60], [10, 40], [39, 38]], true)] },
  graph: { parts: [line(16, 12, 16, 84), line(16, 84, 90, 84), poly([[22, 70], [38, 54], [52, 62], [72, 30], [84, 36]])] },
  scale: {
    parts: [line(50, 16, 50, 78), line(16, 30, 84, 30), poly([[16, 30], [8, 52]]), poly([[16, 30], [24, 52]]), arc(16, 52, 8, 0, 180), poly([[84, 30], [76, 52]]), poly([[84, 30], [92, 52]]), arc(84, 52, 8, 0, 180), line(34, 84, 66, 84)],
  },
};

/** Keyword tokens (English) mapped to a glyph. Longest match wins, so "mobile phone" beats "phone". */
const TOKENS: Record<string, string> = {
  phone: 'phone', mobile: 'phone', smartphone: 'phone', device: 'phone', tablet: 'phone', cellphone: 'phone', app: 'phone', call: 'phone',
  plug: 'plug', socket: 'plug', outlet: 'plug', charger: 'plug', cable: 'plug', connection: 'plug', wire: 'plug',
  bulb: 'bulb', light: 'bulb', lamp: 'bulb', idea: 'bulb', bright: 'bulb', electricity: 'bulb', current: 'bulb', voltage: 'bulb',
  battery: 'battery', cell: 'battery', energy: 'battery', power: 'battery', source: 'battery',
  magnet: 'magnet', magnetic: 'magnet', magnetism: 'magnet', pole: 'magnet', attract: 'magnet',
  resistor: 'resistor', resistance: 'resistor', ohm: 'resistor', circuit: 'resistor',
  book: 'book', lesson: 'book', study: 'book', read: 'book', notes: 'book', notebook: 'book',
  clock: 'clock', time: 'clock', watch: 'clock', hour: 'clock', minute: 'clock',
  water: 'drop', drop: 'drop', liquid: 'drop', rain: 'drop', evaporation: 'drop', river: 'drop', sea: 'drop',
  sun: 'sun', heat: 'sun', solar: 'sun', day: 'sun',
  cloud: 'cloud', sky: 'cloud', weather: 'cloud', steam: 'cloud', vapor: 'cloud',
  tree: 'tree', plant: 'tree', leaf: 'tree', nature: 'tree', forest: 'tree', growth: 'tree',
  flask: 'flask', chemistry: 'flask', experiment: 'flask', lab: 'flask', solution: 'flask', reaction: 'flask',
  ruler: 'ruler', measure: 'ruler', length: 'ruler', geometry: 'ruler', math: 'ruler', triangle: 'ruler',
  laptop: 'laptop', computer: 'laptop', screen: 'laptop', internet: 'laptop', code: 'laptop', software: 'laptop',
  person: 'person', human: 'person', student: 'person', teacher: 'person', body: 'person', people: 'person',
  house: 'house', home: 'house', building: 'house', city: 'house', school: 'house',
  car: 'car', vehicle: 'car', transport: 'car', travel: 'car', road: 'car', speed: 'car',
  gear: 'gear', machine: 'gear', engine: 'gear', work: 'gear', tool: 'gear', settings: 'gear',
  check: 'check', correct: 'check', true: 'check', right: 'check', success: 'check', yes: 'check',
  cross: 'cross', wrong: 'cross', false: 'cross', error: 'cross', no: 'cross', mistake: 'cross',
  question: 'question', ask: 'question', why: 'question', what: 'question', unknown: 'question',
  wave: 'wave', sound: 'wave', frequency: 'wave', signal: 'wave', radio: 'wave', vibration: 'wave',
  star: 'star', important: 'star', favorite: 'star', goal: 'star', award: 'star',
  graph: 'graph', chart: 'graph', data: 'graph', increase: 'graph', decrease: 'graph', statistics: 'graph',
  scale: 'scale', balance: 'scale', weight: 'scale', mass: 'scale', compare: 'scale', justice: 'scale',
};

/** Split a sticker name/keyword into lowercase tokens ("mobile-phone" -> ["mobile","phone"]). */
const tokensOf = (value: string) => value.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/**
 * Choose the drawn diagram for a sticker/illustration node. The model's `keyword` wins over its
 * catalog `name`; an unmatched illustration falls back to the light bulb, which reads as
 * "here is the idea being explained" rather than as a random picture.
 */
export function resolveDiagramGlyph(name?: string, keyword?: string, text?: string): string {
  const sources = [keyword, name, text].filter((s): s is string => !!s && !!s.trim());
  for (const source of sources) {
    for (const token of tokensOf(source)) {
      if (GLYPHS[token]) return token;
      if (TOKENS[token] && GLYPHS[TOKENS[token]]) return TOKENS[token];
    }
  }
  return 'bulb';
}

export function diagramGlyph(key: string): Glyph {
  return GLYPHS[key] ?? GLYPHS.bulb;
}

/** SVG path data for a primitive, in the 100x100 glyph box. */
export function primPath(p: Prim): string {
  switch (p.k) {
    case 'line':
      return `M ${p.x1} ${p.y1} L ${p.x2} ${p.y2}`;
    case 'poly':
      return `M ${p.pts.map(([x, y]) => `${x} ${y}`).join(' L ')}${p.close ? ' Z' : ''}`;
    case 'circle':
      return `M ${p.cx - p.r} ${p.cy} a ${p.r} ${p.r} 0 1 0 ${p.r * 2} 0 a ${p.r} ${p.r} 0 1 0 ${-p.r * 2} 0`;
    case 'rect': {
      const r = Math.min(p.rx ?? 0, p.w / 2, p.h / 2);
      const { x, y, w, h } = p;
      if (!r) return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
      return `M ${x + r} ${y} L ${x + w - r} ${y} Q ${x + w} ${y} ${x + w} ${y + r} L ${x + w} ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} L ${x + r} ${y + h} Q ${x} ${y + h} ${x} ${y + h - r} L ${x} ${y + r} Q ${x} ${y} ${x + r} ${y} Z`;
    }
    case 'arc': {
      const rad = (deg: number) => (deg * Math.PI) / 180;
      const x0 = p.cx + p.r * Math.cos(rad(p.a0));
      const y0 = p.cy + p.r * Math.sin(rad(p.a0));
      const x1 = p.cx + p.r * Math.cos(rad(p.a1));
      const y1 = p.cy + p.r * Math.sin(rad(p.a1));
      const large = Math.abs(p.a1 - p.a0) > 180 ? 1 : 0;
      const sweep = p.a1 > p.a0 ? 1 : 0;
      return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${p.r} ${p.r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    }
    default:
      return '';
  }
}

/** Point the pen sits at while a primitive is drawn to fraction `pp` (0..1). */
export function primTip(p: Prim, pp: number): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, pp));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  switch (p.k) {
    case 'line':
      return { x: lerp(p.x1, p.x2), y: lerp(p.y1, p.y2) };
    case 'poly': {
      const segs = p.pts.length - 1 + (p.close ? 1 : 0);
      if (segs <= 0) return { x: p.pts[0][0], y: p.pts[0][1] };
      const pos = t * segs;
      const i = Math.min(segs - 1, Math.floor(pos));
      const f = pos - i;
      const a = p.pts[i];
      const b = p.pts[(i + 1) % p.pts.length];
      return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f };
    }
    case 'circle': {
      const a = -Math.PI / 2 + t * Math.PI * 2;
      return { x: p.cx + p.r * Math.cos(a), y: p.cy + p.r * Math.sin(a) };
    }
    case 'rect': {
      const per = 2 * (p.w + p.h);
      let d = t * per;
      if (d <= p.w) return { x: p.x + d, y: p.y };
      d -= p.w;
      if (d <= p.h) return { x: p.x + p.w, y: p.y + d };
      d -= p.h;
      if (d <= p.w) return { x: p.x + p.w - d, y: p.y + p.h };
      d -= p.w;
      return { x: p.x, y: p.y + p.h - d };
    }
    case 'arc': {
      const a = ((p.a0 + (p.a1 - p.a0) * t) * Math.PI) / 180;
      return { x: p.cx + p.r * Math.cos(a), y: p.cy + p.r * Math.sin(a) };
    }
    default:
      return { x: 50, y: 50 };
  }
}
