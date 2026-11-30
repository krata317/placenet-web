import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const LENGTH = 6;

/**
 * Six single-character boxes that behave like one field: typing advances,
 * backspace steps back, and pasting a code fills every box at once.
 */
export const OtpInput = ({
  value,
  onChange,
  autoFocus,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
}) => {
  const [chars, setChars] = useState<string[]>(() => value.split('').slice(0, LENGTH));
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  // Keep the boxes in step when the parent resets the value.
  useEffect(() => {
    if (value === chars.join('')) return;
    setChars(value.split('').slice(0, LENGTH));
  }, [value, chars]);

  const commit = (next: string[]) => {
    setChars(next);
    onChange(next.join(''));
  };

  const setDigit = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    if (!digit) return;
    const next = [...chars];
    next[index] = digit;
    commit(next);
    if (index < LENGTH - 1) refs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      const next = [...chars];
      if (next[index]) {
        next[index] = '';
        commit(next);
      } else if (index > 0) {
        next[index - 1] = '';
        commit(next);
        refs.current[index - 1]?.focus();
      }
    }
    if (event.key === 'ArrowLeft' && index > 0) refs.current[index - 1]?.focus();
    if (event.key === 'ArrowRight' && index < LENGTH - 1) refs.current[index + 1]?.focus();
  };

  return (
    <div className="flex gap-2" onPaste={(event) => {
      const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
      if (!pasted) return;
      event.preventDefault();
      commit(pasted.split(''));
      refs.current[Math.min(pasted.length, LENGTH - 1)]?.focus();
    }}>
      {Array.from({ length: LENGTH }).map((_, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={chars[index] ?? ''}
          onChange={(event) => setDigit(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onFocus={(event) => event.currentTarget.select()}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          maxLength={1}
          className={cn(
            'h-12 w-full rounded-xl border border-input bg-card text-center text-lg font-semibold text-foreground shadow-xs',
            'transition-[border-color,box-shadow] duration-200 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20',
            'disabled:bg-muted disabled:text-muted-foreground',
          )}
        />
      ))}
    </div>
  );
};
