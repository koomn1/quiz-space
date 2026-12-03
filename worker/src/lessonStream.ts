/**
 * Incremental reader for a model's streamed lesson JSON.
 * Feed it text chunks; it reports each complete object inside the top-level "steps" array as soon as it closes,
 * so the app can show step 1 while the model is still writing step 2.
 */
export interface LessonStreamEvents {
  /** Lesson-level fields seen before the steps array (title, lang, ...). Sent once, as soon as "steps" starts. */
  header?: Record<string, unknown>;
  steps: unknown[];
}

export class LessonStepScanner {
  private buf = '';
  private pos = 0;
  private inString = false;
  private escaped = false;
  private depth = 0; // depth of {} / [] relative to the whole document
  private stepsDepth = -1; // depth inside the steps array, once found
  private stepStart = -1;
  private headerSent = false;

  push(chunk: string): LessonStreamEvents {
    this.buf += chunk;
    const out: LessonStreamEvents = { steps: [] };
    for (; this.pos < this.buf.length; this.pos++) {
      const ch = this.buf[this.pos];
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (ch === '\\') this.escaped = true;
        else if (ch === '"') this.inString = false;
        continue;
      }
      if (ch === '"') { this.inString = true; continue; }
      if (ch === '{' || ch === '[') {
        this.depth += 1;
        if (ch === '[' && this.stepsDepth < 0 && this.depth === 2 && /"steps"\s*:\s*$/.test(this.buf.slice(0, this.pos))) {
          this.stepsDepth = this.depth;
          if (!this.headerSent) { this.headerSent = true; out.header = this.readHeader(this.pos); }
        } else if (ch === '{' && this.stepsDepth > 0 && this.depth === this.stepsDepth + 1) {
          this.stepStart = this.pos;
        }
      } else if (ch === '}' || ch === ']') {
        if (ch === '}' && this.stepStart >= 0 && this.depth === this.stepsDepth + 1) {
          try { out.steps.push(JSON.parse(this.buf.slice(this.stepStart, this.pos + 1))); } catch { /* malformed step: skip it */ }
          this.stepStart = -1;
        }
        if (ch === ']' && this.depth === this.stepsDepth) this.stepsDepth = -2; // steps array closed
        this.depth -= 1;
      }
    }
    return out;
  }

  private readHeader(arrayPos: number): Record<string, unknown> {
    // Everything before the steps array is flat key/value pairs; close the object and parse it.
    const head = this.buf.slice(0, arrayPos).replace(/,?\s*"steps"\s*:\s*$/, '') + '}';
    try { const parsed = JSON.parse(head); return parsed && typeof parsed === 'object' ? parsed : {}; } catch { return {}; }
  }
}
