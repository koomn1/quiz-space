import React from 'react';
import { Download, FileText, Check, Loader2, AlertCircle, ArrowUpLeft } from 'lucide-react';
import type { CosmoPalette } from './CosmoPalette';
import { downloadCosmoFile, safeFileName } from '../../lib/cosmoFile';

export interface CosmoToolChip { name: string; status: 'running' | 'done' | 'error'; label?: string }
export type CosmoUiAction =
  | { type: 'navigate'; page: string }
  | { type: 'quiz'; id: string }
  | { type: 'whiteboard'; topic: string }
  | { type: 'generate_quiz'; topic: string; amount: number; difficulty: string; mode: 'generate' | 'extract' }
  | { type: 'file'; format: 'txt' | 'md' | 'pdf' | 'csv'; title: string; content: string };

const RUNNING_LABELS_AR: Record<string, string> = {
  search_my_quizzes: 'أبحث في اختباراتك...',
  search_public_quizzes: 'أبحث في الاختبارات العامة...',
  web_search: 'أبحث في الويب...',
  summarize_text: 'ألخّص النص...',
  open_page: 'أفتح الصفحة...',
  open_quiz: 'أفتح الاختبار...',
  explain_on_whiteboard: 'أجهّز السبورة...',
  generate_quiz: 'أبدأ توليد الاختبار...',
  create_file: 'أجهّز الملف...',
};

export function actionLabel(action: CosmoUiAction, isAr: boolean): string {
  if (action.type === 'quiz') return isAr ? 'افتح الاختبار' : 'Open quiz';
  if (action.type === 'whiteboard') return isAr ? 'افتح السبورة' : 'Open whiteboard';
  return isAr ? 'افتح الصفحة' : 'Open page';
}

export function CosmoToolChips({
  chips,
  actions,
  onAction,
  theme,
  isAr,
}: {
  chips?: CosmoToolChip[];
  actions?: CosmoUiAction[];
  onAction?: (action: CosmoUiAction) => void;
  theme: CosmoPalette;
  isAr: boolean;
}) {
  if (!chips?.length && !actions?.length) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2" dir={isAr ? 'rtl' : 'ltr'} aria-live="polite">
      {chips?.map((chip, i) => {
        const tone = chip.status === 'error' ? '#EF4444' : chip.status === 'done' ? '#10B981' : '#2AC3BB';
        return (
          <span
            key={`${chip.name}-${i}`}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
            style={{ borderColor: `${tone}40`, background: `${tone}14`, color: theme.FG }}
          >
            {chip.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: tone }} /> : chip.status === 'done' ? <Check className="h-3.5 w-3.5" style={{ color: tone }} /> : <AlertCircle className="h-3.5 w-3.5" style={{ color: tone }} />}
            {chip.status === 'running' ? (RUNNING_LABELS_AR[chip.name] ?? '...') : chip.label}
          </span>
        );
      })}
      {actions?.filter(action => action.type !== 'generate_quiz' && action.type !== 'file').map((action, i) => (
        <button
          key={`a-${i}`}
          type="button"
          onClick={() => onAction?.(action)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-sm transition-transform active:scale-95"
          style={{ background: 'linear-gradient(135deg,#007472,#2AC3BB)' }}
        >
          {actionLabel(action, isAr)}
          <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
      {actions?.filter((a): a is Extract<CosmoUiAction, { type: 'file' }> => a.type === 'file').map((file, i) => (
        <CosmoFileCard key={`f-${i}`} file={file} theme={theme} isAr={isAr} />
      ))}
    </div>
  );
}

function CosmoFileCard({ file, theme, isAr }: { file: Extract<CosmoUiAction, { type: 'file' }>; theme: CosmoPalette; isAr: boolean }) {
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const name = safeFileName(file.title, file.format);
  const onDownload = async () => {
    setBusy(true);
    setFailed(false);
    try { await downloadCosmoFile(file); } catch (e) { console.error('Cosmo file download failed', e); setFailed(true); } finally { setBusy(false); }
  };
  return (
    <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border p-3" style={{ borderColor: '#2AC3BB40', background: '#2AC3BB12', color: theme.FG }} data-testid="cosmo-file-card">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: '#0f766e', color: '#fff' }}><FileText className="h-5 w-5" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold" dir="auto">{name}</span>
        <span className="block text-xs opacity-70">{failed ? (isAr ? 'تعذر إنشاء الملف، حاول مرة أخرى' : 'Could not create the file, try again') : file.format.toUpperCase()}</span>
      </span>
      <button type="button" onClick={onDownload} disabled={busy} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-sm transition-transform active:scale-95 disabled:opacity-60" style={{ background: '#f97316' }}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
        {isAr ? 'تنزيل' : 'Download'}
      </button>
    </div>
  );
}
