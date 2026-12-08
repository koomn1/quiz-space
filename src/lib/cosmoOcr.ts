/**
 * Reading a photographed or scanned page. The worker has no canvas, so the browser is what turns a PDF page into an
 * image; the transcription itself happens on the worker, which owns the model call and the page cap.
 *
 * Only the pages that need it go through here: a PDF with a real text layer is read by its own text, not by OCR.
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

/** Matches the worker's cap. Five pages of a scan is a lecture handout; more than that is a different feature. */
export const COSMO_OCR_MAX_PAGES = 5;
const RENDER_MAX_WIDTH = 1700;

export interface OcrSource { data: string; mimeType: string; name: string }
export interface OcrOutcome { text: string; pages: number; failed: number[] }

const bytesOf = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * True when this attachment has to be read as a picture: an image always, a PDF only when its own text layer is empty
 * (a scanned document), which is what tells a scan apart from a PDF exported from Word.
 */
export async function looksScanned(att: OcrSource): Promise<boolean> {
  if (att.mimeType.startsWith('image/')) return true;
  if (att.mimeType !== 'application/pdf' && !/\.pdf$/i.test(att.name)) return false;
  try {
    const pdf = await pdfjsLib.getDocument({ data: bytesOf(att.data) }).promise;
    let chars = 0;
    for (let i = 1; i <= Math.min(2, pdf.numPages); i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      chars += content.items.map((item) => ('str' in item ? item.str : '')).join('').length;
    }
    return chars < 40;
  } catch {
    return false;
  }
}

async function pdfPageImages(att: OcrSource): Promise<Array<{ data: string; mimeType: string }>> {
  const pdf = await pdfjsLib.getDocument({ data: bytesOf(att.data) }).promise;
  const total = Math.min(pdf.numPages, COSMO_OCR_MAX_PAGES);
  const images: Array<{ data: string; mimeType: string }> = [];
  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2.4, Math.max(1, RENDER_MAX_WIDTH / base.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const url = canvas.toDataURL('image/jpeg', 0.85);
    images.push({ data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg' });
  }
  return images;
}

/** Transcribes the attachment: one image, or the first five pages of a scanned PDF. Throws when the worker refuses. */
export async function ocrAttachment(att: OcrSource): Promise<OcrOutcome> {
  const images = att.mimeType.startsWith('image/')
    ? [{ data: att.data, mimeType: att.mimeType }]
    : await pdfPageImages(att);
  if (!images.length) return { text: '', pages: 0, failed: [] };
  const [{ fetchWithAuth }, { getApiUrl }] = await Promise.all([import('./authFetch'), import('./origin')]);
  const res = await fetchWithAuth(getApiUrl('/api/ai/cosmo-ocr'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pages: images }),
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(payload.error || `OCR failed (${res.status})`);
  }
  const data = await res.json() as { pages?: Array<{ page: number; text: string }>; failed?: number[] };
  const read = (data.pages || []).filter((p) => p.text && p.text.trim());
  const text = read.map((p) => `--- صفحة ${p.page} ---\n${p.text.trim()}`).join('\n\n');
  return { text, pages: images.length, failed: Array.isArray(data.failed) ? data.failed : [] };
}

/** What the model is told when a page could not be read, so it never answers as if the whole document was read. */
export function ocrCaveat(outcome: OcrOutcome): string {
  if (!outcome.failed.length) return '';
  return `\n\nتنبيه: الصفحة ${outcome.failed.join(' و ')} من ${outcome.pages} لم أستطع قراءتها.`;
}
