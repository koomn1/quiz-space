import { describe, expect, it } from 'vitest';
import { parseTextProtocolQuestions } from './transcriptionTextProtocol';

describe('parseTextProtocolQuestions', () => {
  it("parses the owner's own example", () => {
    const result = parseTextProtocolQuestions('*ما عاصمة آلسعوديه ؟\n+الدمام\n+الطايف\n+الرياض=\n+تبوك');
    expect(result.questions).toHaveLength(1);
    const [question] = result.questions;
    expect(question.text).toBe('ما عاصمة آلسعوديه ؟');
    expect(question.options).toEqual(['الدمام', 'الطايف', 'الرياض', 'تبوك']);
    expect(question.correctIndex).toBe(2);
    expect(question.correctAnswer).toBe('الرياض');
    expect(result.withoutMarkedAnswer).toBe(0);
  });

  it('tolerates a space before the marker and spaces around the equals sign', () => {
    const result = parseTextProtocolQuestions('  * سؤال أول\n  + خيار أ\n  + خيار ب =\n');
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].correctIndex).toBe(1);
    expect(result.questions[0].options).toEqual(['خيار أ', 'خيار ب']);
  });

  it('keeps a question that arrived with no marked answer and counts it', () => {
    const result = parseTextProtocolQuestions('*سؤال بلا إجابة\n+أ\n+ب\n\n*سؤال ثان\n+ج\n+د=');
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0].correctIndex).toBe(-1);
    expect(result.questions[0].correctAnswer).toBe('');
    expect(result.questions[1].correctIndex).toBe(1);
    expect(result.withoutMarkedAnswer).toBe(1);
  });

  it('treats an equals sign inside the option text as text, not as the mark', () => {
    const result = parseTextProtocolQuestions('*ما ناتج 2+2؟\n+2\n+4= لأن 2+2=4\n+5');
    // Only a trailing `=` marks an answer, so this question arrives unmarked and is counted.
    expect(result.questions[0].correctIndex).toBe(-1);
    expect(result.questions[0].options[1]).toBe('4= لأن 2+2=4');
    expect(result.withoutMarkedAnswer).toBe(1);
  });

  it('marks the option when the equals sign is the last thing on the line', () => {
    const result = parseTextProtocolQuestions('*ما ناتج 2+2؟\n+3\n+4 =\n+5');
    expect(result.questions[0].correctIndex).toBe(1);
    expect(result.questions[0].correctAnswer).toBe('4');
  });

  it('ignores a stray line before any question and counts it', () => {
    const result = parseTextProtocolQuestions('مقدمة عن الدرس\n*سؤال\n+أ\n+ب=');
    expect(result.questions).toHaveLength(1);
    expect(result.ignoredLines).toBe(1);
  });

  it('drops a block with fewer than two options but keeps the rest', () => {
    const result = parseTextProtocolQuestions('*ناقص\n+وحيد\n\n*كامل\n+أ\n+ب=');
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].text).toBe('كامل');
  });

  it('reads a whole solved sheet in one pass', () => {
    const lines: string[] = [];
    for (let i = 1; i <= 80; i += 1) {
      lines.push(`*سؤال رقم ${i} عن السد العالي؟`, '+الخيار الأول', '+الخيار الثاني', '+الخيار الثالث=', '+الخيار الرابع', '');
    }
    const result = parseTextProtocolQuestions(lines.join('\n'));
    expect(result.questions).toHaveLength(80);
    expect(result.questions.filter(question => question.correctIndex === 2)).toHaveLength(80);
    expect(result.withoutMarkedAnswer).toBe(0);
  });
});
