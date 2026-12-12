/**
 * A row that is not a question and carries no answer is a description of the document, not a
 * question from it. A live extraction put the topic line in as row 1. This keeps every row that
 * has choices or an answer, and drops a bare sentence that is not shaped as a question.
 */
const INTERROGATIVE_START = /^(?:ما|ماذا|متى|كيف|كم|هل|أين|اين|لماذا|أي|اي|من|إلى|الى|عند|حسب|في أي|في اي|what|which|when|where|who|why|how|is|are|do|does|did|can)\b/iu;

export function isQuestionRow(row: { text?: unknown; options?: unknown; correctAnswer?: unknown; explanation?: unknown; type?: unknown }): boolean {
  const options = Array.isArray(row?.options) ? row.options.filter(option => String(option ?? '').trim().length > 0) : [];
  if (options.length >= 2) return true;
  const text = String(row?.text ?? '').trim();
  if (!text) return false;
  if (String(row?.correctAnswer ?? '').trim() || String(row?.explanation ?? '').trim()) return true;
  if (/[?؟]/u.test(text)) return true;
  return INTERROGATIVE_START.test(text);
}
