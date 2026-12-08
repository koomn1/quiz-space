import { describe, expect, it } from 'vitest';
import { parseDocument, safeFileName } from './cosmoFile';

describe('cosmo file helpers', () => {
  it('parses headings, bullets, numbered items and paragraphs', () => {
    expect(parseDocument('# العنوان\n\nسطر أول\nسطر ثان\n- **نقطة** مهمة\n١. بند')).toEqual([
      { kind: 'h1', text: 'العنوان' },
      { kind: 'p', text: 'سطر أول سطر ثان' },
      { kind: 'li', marker: '•', text: 'نقطة مهمة' },
      { kind: 'li', marker: '١.', text: 'بند' },
    ]);
  });
  it('makes a safe file name', () => {
    expect(safeFileName('ملخص: الخلية/النواة?', 'pdf')).toBe('ملخص الخلية النواة .pdf'.replace(' .', '.'));
    expect(safeFileName('   ', 'txt')).toBe('cosmo.txt');
  });
});
