import React from 'react';
import { Trash2 } from 'lucide-react';
import SwipeRow, { type SwipeAction } from './reactbits/SwipeRow';
import './QuizSwipeDeleteRow.css';

interface QuizSwipeDeleteRowProps {
  quizId: string;
  lang: 'ar' | 'en';
  /** Flip to true once the delete is confirmed: the row runs the React Bits collapse. */
  collapse: boolean;
  /** A full swipe asked to delete; the page still owns the confirmation. */
  onRequestDelete: (quizId: string) => void;
  /** The collapse finished, so the row can be removed from the library. */
  onCollapsed: (quizId: string) => void;
  children: React.ReactNode;
}

/**
 * One quiz card inside the React Bits Swipe Row: swipe it to reveal the delete
 * action, and when the delete is confirmed the card slides away and the row
 * collapses to zero height, so the cards below move up by exactly one card
 * instead of the whole grid reloading under the reader.
 */
export function QuizSwipeDeleteRow({
  quizId,
  lang,
  collapse,
  onRequestDelete,
  onCollapsed,
  children,
}: QuizSwipeDeleteRowProps) {
  const isAr = lang === 'ar';
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState<number | null>(null);

  // The React Bits row needs a pixel height to animate the collapse from; a
  // quiz card is taller than the component's 64px default, so measure it once
  // and follow it when the card reflows.
  React.useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    const read = () => {
      const next = Math.round(element.getBoundingClientRect().height);
      if (next > 0) setHeight((prev) => (prev === next ? prev : next));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const actions = React.useMemo<SwipeAction[]>(
    () => [
      {
        id: 'delete',
        label: isAr ? 'حذف' : 'Delete',
        icon: <Trash2 className="h-5 w-5" aria-hidden="true" />,
      },
    ],
    [isAr],
  );

  return (
    <SwipeRow
      label={isAr ? `اختبار ${quizId}: اسحب لكشف الحذف` : `Quiz ${quizId}: swipe to reveal delete`}
      className={`quiz-swipe-row${height === null ? ' quiz-swipe-row--auto' : ''}`}
      height={height ?? 0}
      radius={24}
      actionWidth={92}
      actions={actions}
      rowColor="transparent"
      // The drawer stays clear: the quiz card is translucent, so a coloured rail
      // behind it would tint the whole card. Only the delete block is red.
      drawerColor="transparent"
      actionColor="#dc2626"
      textColor="#ffffff"
      collapse={collapse}
      onCommit={() => onRequestDelete(quizId)}
      onCollapsed={() => onCollapsed(quizId)}
    >
      <div ref={contentRef} className="quiz-swipe-row__content" data-quiz-swipe-row={quizId}>
        {children}
      </div>
    </SwipeRow>
  );
}

export default QuizSwipeDeleteRow;
