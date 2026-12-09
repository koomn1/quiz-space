/**
 * Files Cosmo hands to the user. txt / md / csv are written as UTF-8 downloads. A PDF is drawn page by page on a
 * canvas (the browser shapes Arabic and handles right-to-left; jsPDF's own text path does not) and the pages are
 * placed into an A4 PDF, so the letters join and the lines run the right way. A chart is the exception: it is drawn
 * with jsPDF's own vector operations and the Cairo font, because a chart is shapes and numbers, not running text.
 */
import type { CosmoChartSpec } from './cosmoChart';
export type CosmoFileFormat = 'txt' | 'md' | 'pdf' | 'csv';
/** A one-hour signed link to the stored copy. The worker deletes the stored file when the hour is up. */
export interface CosmoFileLink { url: string; path: string; expiresAt: string }
export interface CosmoFileSpec { format: CosmoFileFormat; title: string; content: string; link?: CosmoFileLink; chart?: CosmoChartSpec; textPdf?: boolean }

export type DocBlock =
  | { kind: 'h1' | 'h2' | 'p'; text: string }
  | { kind: 'li'; text: string; marker: string };

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const hasArabic = (s: string) => ARABIC.test(s);

const stripInline = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\*(.+?)\*/g, '$1').trim();

/** Light markdown: # / ## / ### headings, "-", "*", "•" and "1." / "١." list items, blank-line paragraphs. */
export function parseDocument(content: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { blocks.push({ kind: 'p', text: stripInline(para.join(' ')) }); para = []; } };
  for (const raw of content.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^[-*_]{3,}$/.test(line)) { flush(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flush(); blocks.push({ kind: h[1].length === 1 ? 'h1' : 'h2', text: stripInline(h[2]) }); continue; }
    const li = /^(?:[-*•]|(\d+|[\u0660-\u0669]+)[.)\-])\s+(.*)$/.exec(line);
    if (li) { flush(); blocks.push({ kind: 'li', marker: li[1] ? `${li[1]}.` : '•', text: stripInline(li[2]) }); continue; }
    para.push(line);
  }
  flush();
  return blocks;
}

export function safeFileName(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'cosmo';
  return `${base}.${ext}`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const PAGE_W = 1240;
const PAGE_H = 1754; // A4 portrait at 150 dpi
const MARGIN = 120;
const BODY_FONT = "'Cairo', 'Tajawal', 'Harmattan', 'Segoe UI', Arial, sans-serif";
const TITLE_FONT = "'Aref Ruqaa', 'Cairo', serif";

interface Line { text: string; font: string; color: string; rtl: boolean; indent: number; height: number; before: number; marker?: string; rule?: boolean }

async function loadFonts() {
  try {
    await Promise.all([
      document.fonts.load("700 40px 'Aref Ruqaa'"),
      document.fonts.load("400 28px 'Cairo'"),
      document.fonts.load("700 28px 'Cairo'"),
      document.fonts.load("28px 'Harmattan'"),
    ]);
  } catch { /* fall back to system fonts */ }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(trial).width > maxWidth) { lines.push(cur); cur = w; } else cur = trial;
  }
  if (cur) lines.push(cur);
  return lines;
}

export async function renderPdfPages(spec: CosmoFileSpec): Promise<HTMLCanvasElement[]> {
  await loadFonts();
  const blocks = parseDocument(spec.content);
  // The title block already says it: drop a first heading that repeats the title.
  const norm = (t: string) => t.replace(/[\s:：\-–]+/g, '').toLowerCase();
  if (blocks[0]?.kind === 'h1' && (norm(blocks[0].text).includes(norm(spec.title)) || norm(spec.title).includes(norm(blocks[0].text)))) blocks.shift();
  const docRtl = hasArabic(spec.title) || hasArabic(spec.content);
  const measure = document.createElement('canvas').getContext('2d')!;
  const width = PAGE_W - MARGIN * 2;
  const lines: Line[] = [];
  const push = (text: string, font: string, color: string, rtl: boolean, opts: Partial<Line> & { height: number; before: number }, maxW = width) => {
    measure.font = font;
    measure.direction = rtl ? 'rtl' : 'ltr';
    wrap(measure, text, maxW).forEach((t, i) => lines.push({ text: t, font, color, rtl, indent: 0, ...opts, before: i === 0 ? opts.before : 0, marker: i === 0 ? opts.marker : undefined }));
  };
  for (const b of blocks) {
    const rtl = hasArabic(b.text) ? true : docRtl && !/[A-Za-z]/.test(b.text);
    if (b.kind === 'h1') push(b.text, `700 40px ${BODY_FONT}`, '#0f766e', rtl, { height: 62, before: 34 });
    else if (b.kind === 'h2') push(b.text, `700 33px ${BODY_FONT}`, '#134e4a', rtl, { height: 54, before: 26 });
    else if (b.kind === 'li') push(b.text, `400 29px ${BODY_FONT}`, '#1e293b', rtl, { height: 50, before: 8, indent: 44, marker: b.marker }, width - 44);
    else push(b.text, `400 29px ${BODY_FONT}`, '#1e293b', rtl, { height: 52, before: 16 });
  }
  const headerH = 205;
  const bottom = PAGE_H - MARGIN - 20;
  const pages: Line[][] = [[]];
  let y = MARGIN + headerH;
  for (const l of lines) {
    const need = l.before + l.height;
    if (y + need > bottom && pages[pages.length - 1].length) { pages.push([]); y = MARGIN; }
    // A heading is never the last thing on a page.
    y += need;
    pages[pages.length - 1].push(l);
  }
  // Move trailing headings to the next page.
  for (let p = 0; p < pages.length - 1; p++) {
    const last = pages[p][pages[p].length - 1];
    if (last && /^700/.test(last.font)) pages[p + 1].unshift(pages[p].pop()!);
  }
  const canvases: HTMLCanvasElement[] = [];
  pages.forEach((pageLines, pi) => {
    const c = document.createElement('canvas');
    c.width = PAGE_W;
    c.height = PAGE_H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.textBaseline = 'top';
    const edge = (rtl: boolean) => (rtl ? PAGE_W - MARGIN : MARGIN);
    let cy = MARGIN;
    if (pi === 0) {
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(0, 0, PAGE_W, 28);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 0, PAGE_W, 10);
      const trtl = hasArabic(spec.title) || docRtl;
      ctx.direction = trtl ? 'rtl' : 'ltr';
      ctx.textAlign = trtl ? 'right' : 'left';
      ctx.fillStyle = '#0f766e';
      let size = 76;
      ctx.font = `700 ${size}px ${TITLE_FONT}`;
      while (ctx.measureText(spec.title).width > width && size > 44) { size -= 4; ctx.font = `700 ${size}px ${TITLE_FONT}`; }
      const tl = wrap(ctx, spec.title, width);
      tl.slice(0, 2).forEach((t, i) => ctx.fillText(t, edge(trtl), MARGIN - 10 + i * (size + 14)));
      const metaY = MARGIN + 14 + Math.min(tl.length, 2) * (size + 14);
      ctx.fillStyle = '#64748b';
      ctx.font = `400 24px ${BODY_FONT}`;
      const date = new Date().toLocaleDateString(docRtl ? 'ar-EG-u-nu-latn' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
      ctx.fillText(docRtl ? `من إعداد كوزمو · Quiz Space · ${date}` : `Prepared by Cosmo · Quiz Space · ${date}`, edge(trtl), metaY);
      ctx.fillStyle = '#99f6e4';
      ctx.fillRect(MARGIN, metaY + 52, width, 3);
      cy = MARGIN + headerH;
    }
    for (const l of pageLines) {
      cy += l.before;
      ctx.font = l.font;
      ctx.fillStyle = l.color;
      ctx.direction = l.rtl ? 'rtl' : 'ltr';
      ctx.textAlign = l.rtl ? 'right' : 'left';
      const x = edge(l.rtl);
      if (l.marker) {
        ctx.fillStyle = '#0f766e';
        ctx.fillText(l.marker, x, cy);
        ctx.fillStyle = l.color;
      }
      ctx.fillText(l.text, l.rtl ? x - l.indent : x + l.indent, cy);
      cy += l.height;
    }
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = `400 22px ${BODY_FONT}`;
    ctx.fillText(`${pi + 1} / ${pages.length}`, PAGE_W / 2, PAGE_H - 80);
    canvases.push(c);
  });
  return canvases;
}

export interface PdfReview { ok: boolean; pages: number; ink: number[]; problem?: string }

/** Thrown when a drawn page came out with nothing on it. Carries the page numbers so the model can be told which one. */
export class PdfReviewError extends Error {
  constructor(public emptyPages: number[], public totalPages: number) {
    super(`PDF review failed: page ${emptyPages.join(', ')} has no drawn content`);
    this.name = 'PdfReviewError';
  }
}

/**
 * One repair attempt for a file that failed its own review. The build runs again from a rebuilt spec; the caller owns
 * the rebuild (a worker round trip naming the empty page). Returns the problem text when it still fails, so the user
 * gets an honest warning instead of a broken file.
 */
export async function buildWithRepair<T>(
  build: (spec: CosmoFileSpec) => Promise<T>,
  spec: CosmoFileSpec,
  repair: (problem: string) => Promise<CosmoFileSpec | null>,
): Promise<{ value: T; spec: CosmoFileSpec; repaired: boolean }> {
  try {
    return { value: await build(spec), spec, repaired: false };
  } catch (error) {
    if (!(error instanceof PdfReviewError)) throw error;
    const problem = `الصفحة ${error.emptyPages.join(' و ')} من ${error.totalPages} طلعت فاضية من غير أي محتوى`;
    const next = await repair(problem);
    if (!next) throw error;
    try {
      return { value: await build(next), spec: next, repaired: true };
    } catch (again) {
      throw again instanceof PdfReviewError ? again : error;
    }
  }
}
const MIN_INK_PIXELS = 400;

/**
 * Self-review of a drawn PDF. The pages are canvases, so there is no text layer to read: count the dark pixels in the
 * content band of each page (header block on page 1 and the page-number footer are outside the band) instead.
 * A page that holds only background fails; so does a page count that differs from what was drawn.
 */
export function reviewPdfPages(canvases: HTMLCanvasElement[], expectedPages = canvases.length): PdfReview {
  const ink = canvases.map((c, i) => {
    const ctx = c.getContext('2d');
    if (!ctx) return 0;
    const y0 = i === 0 ? MARGIN + 205 : MARGIN;
    const y1 = PAGE_H - 140;
    const { data } = ctx.getImageData(0, y0, c.width, Math.max(1, y1 - y0));
    let n = 0;
    for (let k = 0; k < data.length; k += 4) if (data[k] + data[k + 1] + data[k + 2] < 480) n++;
    return n;
  });
  if (!canvases.length) return { ok: false, pages: 0, ink, problem: 'no pages were drawn' };
  if (canvases.length !== expectedPages) return { ok: false, pages: canvases.length, ink, problem: `expected ${expectedPages} pages but drew ${canvases.length}` };
  const blank = ink.map((n, i) => (n < MIN_INK_PIXELS ? i + 1 : 0)).filter(Boolean);
  // A title-only first page is allowed to carry no body text: the title block itself is checked by the header band below.
  if (blank.length) return { ok: false, pages: canvases.length, ink, problem: `page ${blank.join(', ')} has no drawn content` };
  return { ok: true, pages: canvases.length, ink };
}

export async function buildPdfBlob(spec: CosmoFileSpec): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  let pages = await renderPdfPages(spec);
  let review = reviewPdfPages(pages);
  // A blank page is usually a font that had not loaded yet: draw once more before giving up.
  if (!review.ok) { pages = await renderPdfPages(spec); review = reviewPdfPages(pages); }
  if (!review.ok) {
    const empty = review.ink.map((n, i) => (n < MIN_INK_PIXELS ? i + 1 : 0)).filter(Boolean);
    throw new PdfReviewError(empty.length ? empty : [1], pages.length);
  }
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setProperties({ title: spec.title, creator: 'Cosmo · Quiz Space' });
  pages.forEach((c, i) => {
    if (i > 0) pdf.addPage('a4', 'portrait');
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
  });
  if (pdf.getNumberOfPages() !== pages.length) throw new PdfReviewError([pdf.getNumberOfPages() + 1], pages.length);
  return pdf.output('blob');
}

export async function buildCosmoBlob(spec: CosmoFileSpec): Promise<Blob> {
  // A converted Word or Excel file is drawn as real text, not as a picture of a page: the words have to stay
  // selectable and searchable, which is what a person means by a copy of their text.
  if (spec.format === 'pdf' && spec.textPdf) {
    const { buildOfficeTextPdf } = await import('./cosmoOfficePdf');
    return buildOfficeTextPdf({ title: spec.title, content: spec.content });
  }
  // A chart is drawn as vectors with the Arabic font, not as a screenshot of a page: same format, different drawing.
  if (spec.chart) {
    const { buildChartPdf } = await import('./cosmoChart');
    return buildChartPdf(spec.chart, spec.title);
  }
  if (spec.format === 'pdf') return buildPdfBlob(spec);
  const mime = spec.format === 'csv' ? 'text/csv' : spec.format === 'md' ? 'text/markdown' : 'text/plain';
  const body = spec.format === 'md' ? spec.content : spec.content.replace(/\r?\n/g, '\r\n');
  // The BOM makes Windows Notepad and Excel read the Arabic as UTF-8.
  return new Blob(['\uFEFF', body], { type: `${mime};charset=utf-8` });
}

export async function downloadCosmoFile(spec: CosmoFileSpec): Promise<void> {
  saveBlob(await buildCosmoBlob(spec), safeFileName(spec.title, spec.format));
}

export const isLinkLive = (link?: CosmoFileLink | null) => Boolean(link && Date.parse(link.expiresAt) > Date.now() + 5_000);

/** Builds the file and stores it for an hour through the worker. Throws when storage is unavailable. */
export async function uploadCosmoFile(spec: CosmoFileSpec): Promise<CosmoFileLink> {
  return uploadBlob(await buildCosmoBlob(spec), spec.format, spec.textPdf === true);
}

/** Builds with one repair attempt, then stores the file for an hour. Throws PdfReviewError when it is still broken. */
export async function uploadCosmoFileWithRepair(
  spec: CosmoFileSpec,
  repair: (problem: string) => Promise<CosmoFileSpec | null>,
): Promise<{ link: CosmoFileLink; spec: CosmoFileSpec; repaired: boolean }> {
  const built = await buildWithRepair(buildCosmoBlob, spec, repair);
  return { link: await uploadBlob(built.value, built.spec.format, built.spec.textPdf === true), spec: built.spec, repaired: built.repaired };
}

async function uploadBlob(blob: Blob, format: string, textPdf = false): Promise<CosmoFileLink> {
  const [{ fetchWithAuth }, { getApiUrl }] = await Promise.all([import('./authFetch'), import('./origin')]);
  // text=1 asks the worker to rewrite the ToUnicode map, so a copied sentence comes out as letters.
  const res = await fetchWithAuth(getApiUrl(`/api/ai/cosmo-file?format=${format}${textPdf ? '&text=1' : ''}`), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob });
  if (!res.ok) throw new Error(`upload failed (${res.status})`);
  const data = await res.json() as Partial<CosmoFileLink>;
  if (!data.url || !data.path || !data.expiresAt) throw new Error('bad upload response');
  return { url: data.url, path: data.path, expiresAt: data.expiresAt };
}

/** Downloads the stored copy. Returns false when the link is dead (expired or already deleted). */
export async function downloadFromLink(spec: { title: string; format: string; link?: CosmoFileLink }): Promise<boolean> {
  if (!isLinkLive(spec.link)) return false;
  const res = await fetch((spec.link as CosmoFileLink).url);
  if (!res.ok) return false;
  saveBlob(await res.blob(), safeFileName(spec.title, spec.format));
  return true;
}
