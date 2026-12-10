import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArcadeHub } from './ArcadeHub';

// The room's clue moved to the end of the round, so the hub card can no longer
// promise a clue that tells you the meaning before you build the word.
describe('the secret word card describes the room as it is', () => {
  const html = renderToStaticMarkup(<ArcadeHub userId="" />);

  it('no longer promises a meaning clue up front', () => {
    expect(html).not.toContain('دليل يقولك معنى الكلمة');
  });

  it('says the riddle shows once the last letter is placed', () => {
    expect(html).toContain('ولما تكمّل آخر حرف تظهر الفزورة');
  });
});
