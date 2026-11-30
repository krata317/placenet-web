import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  /** Optional trailing count, used for unread badges. */
  count?: number;
}

/**
 * A single segmented control used everywhere a small set of views is toggled,
 * so tab behaviour and styling never diverge between pages.
 */
export const Segmented = <T extends string>({
  value,
  options,
  onChange,
  className,
  size = 'default',
}: {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'default';
}) => (
  <div
    role="tablist"
    className={cn('inline-flex items-center gap-1 rounded-xl border border-border bg-muted/50 p-1', className)}
  >
    {options.map((option) => {
      const active = option.value === value;
      return (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all duration-200',
            size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-[13px]',
            active
              ? 'bg-card text-foreground shadow-xs ring-1 ring-border/70'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
          {typeof option.count === 'number' ? (
            <span
              className={cn(
                'rounded-full px-1.5 text-[10px] font-semibold leading-4',
                active ? 'bg-primary/10 text-primary' : 'bg-foreground/5 text-muted-foreground',
              )}
            >
              {option.count}
            </span>
          ) : null}
        </button>
      );
    })}
  </div>
);
