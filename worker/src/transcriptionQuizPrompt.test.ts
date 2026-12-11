import { describe, expect, it } from 'vitest';
import { buildTranscriptionQuizPrompt } from './transcriptionQuizPrompt';

describe('buildTranscriptionQuizPrompt', () => {
  it('instructs the composer to compare tested facts before writing each item', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', '');
    expect(prompt).toContain('قبل إضافة سؤال جديد');
    expect(prompt).toContain('سجّل الحقيقة التي يختبرها');
    expect(prompt).toContain('قارن الحقيقة المقصودة دلاليًا');
    expect(prompt).toContain('ادمجهما في سؤال واحد');
  });

  it('keeps different quantities distinct and requires an honest post-dedup count', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nنص المصدر.', '');
    expect(prompt).toContain('أما السعة القصوى والتخزين الميت فحقيقتان مختلفتان');
    expect(prompt).toContain('عدد الأسئلة هو عدد الحقائق المفيدة المختلفة');
    expect(prompt).toContain('لا تملأ العدد بأسئلة جديدة لتعويض المكرر');
    expect(prompt).toContain('أخرج الأسئلة المحتفظ بها فقط وبترقيم متتابع');
  });

  it('retains the full ordered transcription and configured allowed question types', () => {
    const prompt = buildTranscriptionQuizPrompt('--- صفحة 1 ---\nصفحة أولى\n--- صفحة 2 ---\nصفحة ثانية', '', ['essay']);
    expect(prompt).toContain('الأنواع المسموحة فقط: essay');
    expect(prompt).toContain('التفريغ الكامل:\n--- صفحة 1 ---\nصفحة أولى\n--- صفحة 2 ---\nصفحة ثانية');
  });
});
