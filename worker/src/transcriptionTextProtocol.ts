/**
 * The plain-text question protocol the owner asked for: `*` opens a question, `+` is one option,
 * `=` marks the correct option against it, a blank line closes the block.
 *
 *   *ما عاصمة آلسعوديه ؟
 *   +الدمام
 *   +الطايف
 *   +الرياض=
 *   +تبوك
 *
 * A plain-text answer carries far more questions per model call than a JSON array, so a whole
 * document can arrive in one or two calls, and the parse is deterministic.
 */
export interface TextProtocolQuestion {
  number: number;
  text: string;
  type: 'mcq';
  options: string[];
  correctIndex: number;
  correctAnswer: string;
  explanation: string;
}

export interface TextProtocolResult {
  questions: TextProtocolQuestion[];
  /** Questions that arrived with no `=` on any option. They are kept, with the key unset. */
  withoutMarkedAnswer: number;
  /** Lines that were neither a question, an option, nor a continuation of an option. */
  ignoredLines: number;
}

const QUESTION_LINE = /^\s*\*(.*)$/u;
const OPTION_LINE = /^\s*\+(.*)$/u;

function clean(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

/** Reads the plain-text protocol into question rows, tolerating the usual hand-typed variations. */
export function parseTextProtocolQuestions(raw: string): TextProtocolResult {
  const questions: TextProtocolQuestion[] = [];
  let withoutMarkedAnswer = 0;
  let ignoredLines = 0;
  let current: { text: string; options: string[]; marked: number } | null = null;

  const flush = () => {
    if (!current) return;
    const text = clean(current.text);
    const options = current.options.map(clean).filter(Boolean);
    if (text && options.length >= 2) {
      const markedIndex = current.marked >= 0 && current.marked < options.length ? current.marked : -1;
      if (markedIndex < 0) withoutMarkedAnswer += 1;
      questions.push({
        number: questions.length + 1,
        text,
        type: 'mcq',
        options,
        correctIndex: markedIndex,
        correctAnswer: markedIndex >= 0 ? options[markedIndex] : '',
        explanation: '',
      });
    }
    current = null;
  };

  for (const line of String(raw ?? '').split(/\r?\n/)) {
    const questionMatch = line.match(QUESTION_LINE);
    if (questionMatch) {
      flush();
      current = { text: questionMatch[1], options: [], marked: -1 };
      continue;
    }
    const optionMatch = line.match(OPTION_LINE);
    if (optionMatch && current) {
      const body = optionMatch[1];
      // A trailing `=` marks the answer; one in the middle is part of the text.
      const isMarked = /=\s*$/u.test(body);
      const text = body.replace(/=\s*$/u, '');
      const state = current as { text: string; options: string[]; marked: number };
      state.options.push(text);
      if (isMarked) state.marked = state.options.length - 1;
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (current) {
      const state = current as { text: string; options: string[]; marked: number };
      // A stray line under a question continues the option it follows, which is what a wrapped
      // option looks like in a PDF transcription.
      if (state.options.length > 0) state.options[state.options.length - 1] += ` ${line}`;
      else state.text += ` ${line}`;
      continue;
    }
    ignoredLines += 1;
  }
  flush();
  return { questions, withoutMarkedAnswer, ignoredLines };
}
