/**
 * The checks behind the drawing rules the owner set: the board must be lively, but a shape that
 * carries nothing the step says, or a shape an earlier step already showed, is not a drawing. A
 * location step is checked for the three elements that make it readable as a map (the river running
 * north, the delta, the sea as its own line with the sea named), and a map that cannot carry them
 * becomes a text step instead of a border with nothing to identify it.
 *
 * These are checks on what a step contains, never keyword-to-glyph matching: nothing here invents a
 * drawing, it only sends a step back once or removes what it cannot justify.
 */

const DRAWING_TYPES = new Set(['path', 'line', 'curve', 'ellipse', 'rectangle']);

export interface NodeLike {
  type?: string;
  d?: string;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  w?: number;
  h?: number;
  text?: string;
}

export interface StepLike {
  title?: string;
  narration?: string;
  intent?: string;
  nodes?: NodeLike[];
}

const numbers = (d: string): number[] => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const points = (d: string): [number, number][] => {
  const n = numbers(d);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]]);
  return out;
};

/** A straight run across the drawing: the sea is drawn as a line, so it has to be one. */
export function hasHorizontalRun(node: NodeLike, minSpan = 240): boolean {
  if (node.type === 'line') return Math.abs((node.y2 ?? 0) - (node.y ?? 0)) <= 8 && Math.abs((node.x2 ?? 0) - (node.x ?? 0)) >= minSpan;
  if (node.type !== 'path' || !node.d) return false;
  const pts = points(node.d);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (Math.abs(y1 - y0) <= 8 && Math.abs(x1 - x0) >= minSpan) return true;
  }
  return false;
}

/** How far a drawing reaches top to bottom: a river runs, so it has vertical extent. */
export function verticalExtent(node: NodeLike): number {
  if (node.type === 'path' && node.d) {
    const ys = points(node.d).map(([, y]) => y);
    if (ys.length < 2) return 0;
    return Math.max(...ys) - Math.min(...ys);
  }
  if (node.type === 'ellipse' || node.type === 'rectangle') return node.h ?? 0;
  if (node.type === 'line' || node.type === 'curve') return Math.abs((node.y2 ?? 0) - (node.y ?? 0));
  return 0;
}

/** A step about where something is, in either language, and not a step that merely mentions a river. */
export function isLocationStep(step: StepLike): boolean {
  const words = `${step.title ?? ''} ${step.narration ?? ''}`;
  const cue = /موقع|أين تقع|تقع|خريطة|\bmap\b|\blocated\b|\blocation\b|\bwhere\b/i.test(words);
  const geo = /مصر|النيل|نهر|بحر|دلتا|دلتا|\bnile\b|\bsea\b|\bdelta\b|\begypt\b/i.test(words);
  return cue && geo;
}

/** The three things a map step must carry as nodes, each checked on the step itself. */
export function missingMapElements(step: StepLike): string[] {
  const nodes = step.nodes ?? [];
  const drawings = nodes.filter(n => DRAWING_TYPES.has(n.type ?? ''));
  const texts = nodes.filter(n => n.type === 'text' && (n.text ?? '').trim()).map(n => n.text!.trim());
  const missing: string[] = [];
  if (!drawings.some(n => verticalExtent(n) >= 200)) missing.push('the Nile running from south to north');
  if (!drawings.some(n => hasHorizontalRun(n, 240))) missing.push('the sea as its own straight line above the coast');
  if (!texts.some(t => /بحر|متوسط|\bsea\b|mediterran/i.test(t))) missing.push('the sea named in a text on the board');
  return missing;
}

/** The same drawing twice says nothing new: the board is the only thing that changes between steps. */
export function drawingSignature(nodes: NodeLike[] | undefined): string[] {
  return (nodes ?? [])
    .filter(n => DRAWING_TYPES.has(n.type ?? ''))
    .map(n => {
      if (n.type === 'path' && n.d) {
        return `path:${numbers(n.d).map(v => Math.round(v / 12) * 12).join(',')}`;
      }
      const box = `${Math.round((n.w ?? 0) / 16)}x${Math.round((n.h ?? 0) / 16)}`;
      return `${n.type}:${box}`;
    });
}

/** The strokes a drawing is made of, rounded to the board grid, so the same shape matches. */
const pointKeys = (d: string | undefined): string[] =>
  (d ? points(d) : []).map(([x, y]) => `${Math.round(x / 12) * 12},${Math.round(y / 12) * 12}`);

/**
 * A drawing that is most of an earlier step's drawing is the same drawing: the summary that redrew
 * the map without its sea is the same shape minus a line, and comparing whole nodes never caught it.
 */
export function repeatsEarlierDrawing(node: NodeLike, earlierSteps: StepLike[] = []): boolean {
  if (node.type !== 'path' || !node.d) return false;
  const mine = pointKeys(node.d);
  if (mine.length < 6) return false;
  for (const step of earlierSteps) {
    for (const other of step.nodes ?? []) {
      if (other.type !== 'path' || !other.d) continue;
      const theirs = new Set(pointKeys(other.d));
      const shared = mine.filter(k => theirs.has(k)).length;
      if (shared / mine.length >= 0.8) return true;
    }
  }
  return false;
}

export interface StripResult {
  /** The step without the drawings that carried nothing. */
  step: StepLike;
  /** Why each removed drawing went, in the order it was removed. */
  removed: string[];
}

/**
 * Removes a drawing that carries nothing the step says: a single bare shape with nothing named on it
 * (the blank ellipse), or a drawing an earlier step already showed. When no drawing is left the step
 * is a text step, which is the honest result.
 */
export function stripUnjustifiedDrawings(step: StepLike, earlierSteps: StepLike[] = []): StripResult {
  const nodes = step.nodes ?? [];
  const drawings = nodes.filter(n => DRAWING_TYPES.has(n.type ?? ''));
  if (!drawings.length) return { step, removed: [] };
  const earlier = new Set(earlierSteps.flatMap(s => drawingSignature(s.nodes)));
  const removed: string[] = [];
  const keep = new Set<NodeLike>();
  for (const node of drawings) {
    const sig = drawingSignature([node])[0];
    if (earlier.has(sig)) { removed.push(`a drawing this lesson already showed (${node.type})`); continue; }
    if (repeatsEarlierDrawing(node, earlierSteps)) { removed.push('a drawing most of which an earlier step already showed'); continue; }
    keep.add(node);
  }
  const survivors = drawings.filter(n => keep.has(n));
  // One bare primitive is decoration, not an explanation: nothing in the step names it.
  if (survivors.length === 1 && (survivors[0].type === 'ellipse' || survivors[0].type === 'rectangle')) {
    removed.push(`a single ${survivors[0].type} with nothing named on it`);
    keep.delete(survivors[0]);
  }
  if (!removed.length) return { step, removed: [] };
  const kept = nodes.filter(n => !DRAWING_TYPES.has(n.type ?? '') || keep.has(n));
  return { step: { ...step, nodes: kept }, removed };
}

/** A map step that cannot carry its three elements is a text step, not a border with no sea. */
export function asTextStep(step: StepLike): StepLike {
  const nodes = (step.nodes ?? []).filter(n => !DRAWING_TYPES.has(n.type ?? ''));
  return { ...step, nodes };
}

/** A closed outline in a location step is an invented border: the real coastline is not a shape we can draw. */
export function isClosedOutline(node: NodeLike): boolean {
  return node.type === 'path' && /z/i.test(node.d ?? '');
}

/** Keeps the open strokes of a path and drops any closed subpath, so a border cannot take the sea and the river with it. */
export function openStrokes(d: string): string {
  return (d.match(/[Mm][^Mm]*/g) ?? [])
    .filter(seg => !/z/i.test(seg))
    .map(seg => seg.trim())
    .join(' ')
    .trim();
}

/** Drops a closed border from a map step, keeping the river, the delta and the sea that share its path. */
export function dropClosedBorders(step: StepLike): StripResult {
  const nodes = step.nodes ?? [];
  const removed: string[] = [];
  const kept: NodeLike[] = [];
  for (const node of nodes) {
    if (!isClosedOutline(node)) {
      kept.push(node);
      continue;
    }
    removed.push('a closed outline of the country, which is an invented border');
    const open = openStrokes(node.d ?? '');
    if (open) kept.push({ ...node, d: open });
  }
  if (!removed.length) return { step, removed: [] };
  return { step: { ...step, nodes: kept }, removed };
}
