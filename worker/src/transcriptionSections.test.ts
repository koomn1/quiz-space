import { describe, expect, it } from 'vitest';
import { splitTranscriptionSections, TRANSCRIPTION_SECTION_MAX_CHARS, TRANSCRIPTION_SECTION_MIN_CHARS } from './transcriptionSections';

function solvedSheet(count: number): string {
  const lines: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    lines.push(`${i} In animal production, question number ${i} asks about welfare state ${i}?`);
    lines.push(`a Compete with other animals ${i}`);
    lines.push(`b Increase its body weight ${i}`);
    lines.push(`c Cope with its environment ${i}`);
    lines.push(`d Reproduce more offspring ${i}`);
    lines.push('');
  }
  return lines.join('\n');
}

describe('splitTranscriptionSections', () => {
  it('uses 6,000 character sections', () => {
    expect(TRANSCRIPTION_SECTION_MAX_CHARS).toBe(6_000);
    expect(TRANSCRIPTION_SECTION_MIN_CHARS).toBe(500);
  });

  it('never drops a character', () => {
    const text = solvedSheet(60);
    const sections = splitTranscriptionSections(text);
    expect(sections.map(section => section.text).join('')).toBe(text);
  });

  it('cuts a document of 60 questions into several sections', () => {
    const sections = splitTranscriptionSections(solvedSheet(60));
    expect(sections.length).toBeGreaterThanOrEqual(2);
    // Every section but the last is cut at the section size; the last one is what remains.
    const oversized = sections.filter(section => section.text.length > TRANSCRIPTION_SECTION_MAX_CHARS);
    expect(oversized.length).toBeLessThanOrEqual(1);
  });

  it('never ends a section on a stem whose choices are in the next one', () => {
    const sections = splitTranscriptionSections(solvedSheet(60));
    for (const section of sections.slice(0, -1)) {
      const lines = section.text.split('\n').filter(line => line.trim());
      const lastLine = lines[lines.length - 1] || '';
      expect(/^\s*(?:[a-d]|[0-9]{1,4}\s*[.)])/u.test(lastLine)).toBe(true);
      expect(lastLine.trim()).not.toMatch(/^[0-9]{1,4}\s/);
    }
  });

  it('folds a stub tail into the section before it', () => {
    const text = solvedSheet(10) + 'ملاحظة قصيرة في آخر الصفحة.';
    const sections = splitTranscriptionSections(text, 900);
    const last = sections[sections.length - 1];
    expect(last.text.trim().length).toBeGreaterThanOrEqual(TRANSCRIPTION_SECTION_MIN_CHARS);
  });
});
