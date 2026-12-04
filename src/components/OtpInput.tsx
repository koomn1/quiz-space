import React, { useRef, useState } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  id: string;
  length?: number;
  label: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  onComplete?: () => void;
}

// Slot-style one-time-code input. A single real input sits on top of the
// slots, so paste, SMS/email autofill (one-time-code) and the numeric
// keyboard work natively.
export function OtpInput({ value, onChange, id, length = 6, label, invalid, describedBy, disabled, onComplete }: OtpInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, length - 1);

  const handle = (raw: string) => {
    const next = raw.replace(/\D/g, '').slice(0, length);
    onChange(next);
    if (next.length === length && value.length !== length) onComplete?.();
  };

  return (
    <div className="relative mx-auto w-full max-w-xs" dir="ltr" onClick={() => ref.current?.focus()}>
      <div className="flex justify-between gap-2" aria-hidden="true">
        {Array.from({ length }).map((_, i) => {
          const char = value[i] || '';
          const isActive = focused && i === activeIndex && !disabled;
          return (
            <div
              key={i}
              className={`flex h-14 w-11 items-center justify-center rounded-2xl border-2 font-mono text-2xl font-black transition-all duration-200 sm:w-12 ${
                invalid ? 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200'
                : char ? 'scale-105 border-[#007472] bg-[#007472]/10 text-slate-900 shadow-md shadow-[#007472]/20 dark:border-[#2AC3BB] dark:bg-[#2AC3BB]/10 dark:text-white'
                : isActive ? 'border-[#EE8361] bg-white text-slate-900 ring-4 ring-[#EE8361]/25 dark:bg-slate-900 dark:text-white'
                : 'border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-900/60'
              }`}
            >
              {char || (isActive ? <span className="h-6 w-0.5 rounded bg-[#EE8361] motion-safe:animate-pulse" /> : null)}
            </div>
          );
        })}
      </div>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d*"
        maxLength={length}
        autoFocus
        disabled={disabled}
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => handle(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
      />
    </div>
  );
}
