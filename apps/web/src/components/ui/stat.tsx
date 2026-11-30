import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A dashboard metric. The value is the loudest element; the label and hint stay
 * quiet so a row of stats reads as one line rather than four competing cards.
 */
export const Stat = ({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  className?: string;
}) => (
  <div className={cn('rounded-2xl border border-border bg-card p-5 shadow-soft', className)}>
    <div className="flex items-center justify-between gap-3">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      {icon ? <span className="text-muted-foreground/60">{icon}</span> : null}
    </div>
    <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">{value}</p>
    {hint ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : null}
  </div>
);
