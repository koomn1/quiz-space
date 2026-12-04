import React, { useEffect, useRef, useState } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  id: string;
  length?: number;
  label: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  status?: 'idle' | 'checking' | 'success' | 'error';
  onComplete?: (code: string) => void;
  onErrorDone?: () => void;
}

const OTP_CSS = `
@keyframes qs-otp-spark { from { stroke-dashoffset: 1; opacity: 1; } 70% { opacity: 1; } to { stroke-dashoffset: 0; opacity: 0; } }
@keyframes qs-otp-pop { 0% { transform: translateY(6px) scale(.7); opacity: 0; } 60% { transform: translateY(-2px) scale(1.15); opacity: 1; } 100% { transform: none; } }
@keyframes qs-otp-seal { 0% { box-shadow: 0 0 0 0 rgba(42,195,187,.55); } 100% { box-shadow: 0 0 0 16px rgba(42,195,187,0); } }
@keyframes qs-otp-shake { 20%,60% { transform: translateX(-6px); } 40%,80% { transform: translateX(6px); } }
.qs-otp-slot { transition: transform .45s cubic-bezier(.2,.9,.25,1.2), border-color .2s, background-color .2s, box-shadow .2s; will-change: transform; }
.qs-otp-spark { stroke-dasharray: 1; stroke-dashoffset: 1; opacity: 0; animation: qs-otp-spark .6s ease-out; }
.qs-otp-char { animation: qs-otp-pop .3s ease-out; }
.qs-otp-sealed { animation: qs-otp-seal .7s ease-out; }
.qs-otp-invalid { animation: qs-otp-shake .35s ease-in-out; }
@keyframes qs-otp-badge { 0% { transform: scale(0); opacity: 0; } 70% { transform: scale(1.25); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
.qs-otp-badge { animation: qs-otp-badge .35s cubic-bezier(.2,.9,.25,1.2) both; }
@media (prefers-reduced-motion: reduce) { .qs-otp-slot, .qs-otp-spark, .qs-otp-char, .qs-otp-sealed, .qs-otp-invalid, .qs-otp-badge { animation: none !important; transition: none !important; } }
`;

// Slot-style one-time-code input. A single real input sits on top of the
// slots, so paste, autofill (one-time-code) and the numeric keyboard work
// natively. The slots fan out along an arc, spark when filled and "seal"
// (line up and glow) once the code is complete.
export function OtpInput({ value, onChange, id, length = 6, label, invalid: invalidProp, describedBy, disabled, status = 'idle', onComplete, onErrorDone }: OtpInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const invalid = invalidProp || status === 'error';
  const ok = status === 'success';
  const activeIndex = Math.min(value.length, length - 1);
  const complete = value.length === length;
  const mid = (length - 1) / 2;

  useEffect(() => {
    if (status !== 'error') return;
    const timer = window.setTimeout(() => {
      onChange('');
      onErrorDone?.();
      window.setTimeout(() => ref.current?.focus(), 30);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [status]);

  const handle = (raw: string) => {
    if (status !== 'idle') return;
    const next = raw.replace(/\D/g, '').slice(0, length);
    onChange(next);
    if (next.length === length && value.length !== length) onComplete?.(next);
  };

  return (
    <div className="relative mx-auto w-full max-w-xs pb-3 pt-2" dir="ltr" onClick={() => ref.current?.focus()}>
      <style>{OTP_CSS}</style>
      <div className={`flex justify-between gap-2 ${status === 'error' ? 'qs-otp-invalid' : ''}`} aria-hidden="true">
        {Array.from({ length }).map((_, i) => {
          const char = value[i] || '';
          const isActive = focused && i === activeIndex && !disabled && !complete;
          const offset = i - mid;
          const straight = complete || invalid || ok;
          const angle = straight ? 0 : offset * 4.5;
          const drop = straight ? 0 : offset * offset * 1.6;
          const lift = isActive ? -6 : 0;
          return (
            <div
              key={i}
              className={`qs-otp-slot relative flex h-14 w-11 items-center justify-center rounded-2xl border-2 font-mono text-2xl font-black sm:w-12 ${complete && !invalid && status !== 'checking' ? 'qs-otp-sealed' : ''} ${
                ok ? 'border-[#16a34a] bg-[#16a34a]/10 text-slate-900 dark:text-white'
                : invalid ? 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-200'
                : complete ? 'border-[#2AC3BB] bg-[#2AC3BB]/15 text-slate-900 dark:text-white'
                : char ? 'border-[#007472] bg-[#007472]/10 text-slate-900 shadow-md shadow-[#007472]/20 dark:border-[#2AC3BB] dark:bg-[#2AC3BB]/10 dark:text-white'
                : isActive ? 'border-[#EE8361] bg-white text-slate-900 ring-4 ring-[#EE8361]/25 dark:bg-slate-900 dark:text-white'
                : 'border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-900/60'
              }`}
              style={{ transform: `translateY(${drop + lift}px) rotate(${angle}deg)`, transitionDelay: complete ? `${i * 40}ms` : '0ms' }}
            >
              {char ? <span key={`c${i}${char}`} className="qs-otp-char">{char}</span> : (isActive ? <span className="h-6 w-0.5 rounded bg-[#EE8361] motion-safe:animate-pulse" /> : null)}
              {(ok || status === 'error') ? (
                <span
                  className={`qs-otp-badge absolute -top-2 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full text-white shadow ${ok ? 'bg-[#16a34a]' : 'bg-rose-500'}`}
                  style={{ animationDelay: `${i * 70}ms` }}
                  data-testid={ok ? 'otp-check' : 'otp-x'}
                >
                  <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    {ok ? <path d="M2.5 6.5l2.2 2.2L9.5 3.5" /> : <path d="M3 3l6 6M9 3l-6 6" />}
                  </svg>
                </span>
              ) : null}
              {char && status === 'idle' ? (
                <svg key={`s${i}${char}`} className="pointer-events-none absolute -inset-0.5 h-[calc(100%+4px)] w-[calc(100%+4px)]" viewBox="0 0 48 60" fill="none">
                  <rect className="qs-otp-spark" x="1" y="1" width="46" height="58" rx="14" pathLength="1" stroke="#EE8361" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              ) : null}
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
