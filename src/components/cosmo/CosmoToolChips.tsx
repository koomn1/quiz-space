import React from 'react';
import { Check, Loader2, AlertCircle, ArrowUpLeft } from 'lucide-react';
import type { CosmoPalette } from './CosmoPalette';

export interface CosmoToolChip { name: string; status: 'running' | 'done' | 'error'; label?: string }
export type CosmoUiAction =
  | { type: 'navigate'; page: string }
  | { type: 'quiz'; id: string }
  | { type: 'whiteboard'; topic: string }
  | { type: 'generate_quiz'; topic: string; amount: number; difficulty: string; mode: 'generate' | 'extract' };

const RUNNING_LABELS_AR: Record<string, string> = {
  search_my_quizzes: 'أبحث في اختباراتك...',
  search_public_quizzes: 'أبحث في الاختبارات العامة...',
  web_search: 'أبحث في الويب...',
  summarize_text: 'ألخّص النص...',
  open_page: 'أفتح الصفحة...',
  open_quiz: 'أفتح الاختبار...',
  explain_on_whiteboard: 'أجهّز السبورة...',
  generate_quiz: 'أبدأ توليد الاختبار...',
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
        const tone = chip.status === 'error' ? '#EF4444' : chip.status === 'done' ? '#10B981' : 'var(--color-secondary)';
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
      {actions?.filter(action => action.type !== 'generate_quiz').map((action, i) => (
        <button
          key={`a-${i}`}
          type="button"
          onClick={() => onAction?.(action)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-sm transition-transform active:scale-95"
          style={{ background: 'linear-gradient(135deg,var(--color-primary),var(--color-secondary))' }}
        >
          {actionLabel(action, isAr)}
          <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
