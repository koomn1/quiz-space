/** A bounded transcription section. Offsets are UTF-16 indices in the original string. */
export interface TranscriptionSection {
  index: number;
  start: number;
  end: number;
  text: string;
}

// One call is asked to carry one section. At about 450 characters per question, 6,000 characters
// is 13 to 15 questions, roughly 3,000 output tokens against the composer's 8,000 cap, so the
// model is never asked for more than it can return in one reply. 24,000 put 50 questions in a
// single request, and a live run came back with 45 of a document's 80.
export const TRANSCRIPTION_SECTION_MAX_CHARS = 6_000;

// A section shorter than this is folded into the one before it: a stub section costs a model call
// and produces nothing worth having.
export const TRANSCRIPTION_SECTION_MIN_CHARS = 500;

const QUESTION_MARKER = /^\s*(?:[0-9]{1,4}|[\u0660-\u0669]{1,4})\s*[.)\-:]\s+\S/u;
const OPTION_MARKER = /^\s*(?:[a-dA-D]|[أ-د])\s*[.)\-:]?\s+\S/u;

/** True when the text ends inside a question: a stem with fewer than two choices under it. */
function endsInsideQuestion(tail: string): boolean {
  const lines = tail.split(/\r?\n/);
  let markerAt = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (QUESTION_MARKER.test(lines[i])) { markerAt = i; break; }
  }
  if (markerAt < 0) return false;
  const choices = lines.slice(markerAt + 1).filter(line => OPTION_MARKER.test(line)).length;
  return choices < 2;
}

/** Where to cut so a question stem keeps its choices, given the paragraph-aware candidate. */
function avoidSplittingAQuestion(text: string, start: number, end: number): number {
  const floor = start + Math.floor((end - start) * 0.5);
  const tailStart = Math.max(start, end - 400);
  const tail = text.slice(tailStart, end);
  if (!endsInsideQuestion(tail)) return end;
  // Move the cut back to the start of the line that opens the unfinished question.
  const tailLines = tail.split(/\r?\n/);
  let offset = 0;
  let cut = -1;
  for (let i = 0; i < tailLines.length; i += 1) {
    if (QUESTION_MARKER.test(tailLines[i])) cut = tailStart + offset;
    offset += tailLines[i].length + 1;
  }
  return cut > floor ? cut : end;
}

/** Split the whole transcript without dropping characters; prefer paragraph/sentence boundaries. */
export function splitTranscriptionSections(
  transcription: string,
  maxChars = TRANSCRIPTION_SECTION_MAX_CHARS,
  minChars = TRANSCRIPTION_SECTION_MIN_CHARS,
): TranscriptionSection[] {
  if (!Number.isInteger(maxChars) || maxChars < 1) throw new Error('maxChars must be a positive integer');
  const sections: TranscriptionSection[] = [];
  let start = 0;
  while (start < transcription.length) {
    const maxEnd = Math.min(transcription.length, start + maxChars);
    let end = maxEnd;
    if (end < transcription.length) {
      const minEnd = start + Math.floor(maxChars * 0.65);
      const candidates = [
        transcription.lastIndexOf('\n\n', end),
        transcription.lastIndexOf('\n', end),
        transcription.lastIndexOf('. ', end),
        transcription.lastIndexOf('؟ ', end),
        transcription.lastIndexOf('! ', end),
        transcription.lastIndexOf('。', end),
        transcription.lastIndexOf('；', end),
        transcription.lastIndexOf('; ', end),
        transcription.lastIndexOf('? ', end),
      ];
      const boundary = Math.max(...candidates.filter(candidate => candidate >= minEnd));
      if (boundary > start) {
        const separator = transcription[boundary];
        const separatorLength = separator === '\n' || separator === '。' || separator === '；' ? 1 : 2;
        end = Math.min(maxEnd, boundary + separatorLength);
      }
      end = avoidSplittingAQuestion(transcription, start, end);
    }
    if (end <= start) end = Math.min(transcription.length, start + maxChars);
    sections.push({ index: sections.length + 1, start, end, text: transcription.slice(start, end) });
    start = end;
  }
  // Fold a stub tail section into the one before it rather than spending a call on it.
  if (sections.length > 1 && sections[sections.length - 1].text.trim().length < minChars) {
    const last = sections.pop()!;
    const previous = sections[sections.length - 1];
    previous.end = last.end;
    previous.text = transcription.slice(previous.start, previous.end);
  }
  return sections.map((section, index) => ({ ...section, index: index + 1 }));
}
