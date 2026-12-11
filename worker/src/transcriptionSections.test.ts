import { describe, expect, it } from 'vitest';
import { splitTranscriptionSections } from './transcriptionSections';

describe('splitTranscriptionSections', () => {
  it('covers all source characters exactly once across bounded sections', () => {
    const source = `${'أول فقرة.\n\n'.repeat(40)}${'ثاني جزء؟ '.repeat(40)}`;
    const sections = splitTranscriptionSections(source, 100);
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.every(section => section.text.length <= 100)).toBe(true);
    expect(sections.map(section => section.text).join('')).toBe(source);
    expect(sections[0].start).toBe(0);
    expect(sections.at(-1)?.end).toBe(source.length);
    sections.slice(1).forEach((section, i) => expect(section.start).toBe(sections[i].end));
  });

  it('never exceeds the bound when a sentence separator is at the edge', () => {
    const sections = splitTranscriptionSections('x'.repeat(98) + '. ' + 'y'.repeat(20), 100);
    expect(sections.every(section => section.text.length <= 100)).toBe(true);
    expect(sections.map(section => section.text).join('')).toBe('x'.repeat(98) + '. ' + 'y'.repeat(20));
  });

  it('leaves short input in one section and handles the exact limit', () => {
    expect(splitTranscriptionSections('short', 10)).toHaveLength(1);
    expect(splitTranscriptionSections('x'.repeat(10), 10)).toHaveLength(1);
  });
});
