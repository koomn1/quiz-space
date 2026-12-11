/** A bounded transcription section. Offsets are UTF-16 indices in the original string. */
export interface TranscriptionSection {
  index: number;
  start: number;
  end: number;
  text: string;
}

export const TRANSCRIPTION_SECTION_MAX_CHARS = 24_000;

/** Split the whole transcript without dropping characters; prefer paragraph/sentence boundaries. */
export function splitTranscriptionSections(
  transcription: string,
  maxChars = TRANSCRIPTION_SECTION_MAX_CHARS,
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
    }
    if (end <= start) end = Math.min(transcription.length, start + maxChars);
    sections.push({ index: sections.length + 1, start, end, text: transcription.slice(start, end) });
    start = end;
  }
  return sections;
}
