import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

const tones = {
  info: { wrapper: 'border-border bg-muted/60 text-foreground', icon: 'text-muted-foreground', Icon: Info },
  success: { wrapper: 'border-success/25 bg-success/10 text-foreground', icon: 'text-success', Icon: CheckCircle2 },
  warning: { wrapper: 'border-warning/25 bg-warning/10 text-foreground', icon: 'text-warning', Icon: TriangleAlert },
  error: { wrapper: 'border-destructive/25 bg-destructive/10 text-foreground', icon: 'text-destructive', Icon: AlertCircle },
} as const;

export const Alert = ({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children?: ReactNode;
  className?: string;
}) => {
  const { wrapper, icon, Icon } = tones[tone];
  return (
    <div className={cn('flex gap-3 rounded-xl border px-4 py-3.5 text-sm', wrapper, className)} role="status">
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', icon)} />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-medium text-foreground">{title}</p> : null}
        {children ? <div className="text-[13px] leading-relaxed text-muted-foreground">{children}</div> : null}
      </div>
    </div>
  );
};

export const Spinner = ({ className }: { className?: string }) => (
  <Loader2 className={cn('h-4 w-4 animate-spin', className)} />
);

export const LoadingState = ({ label = 'Loading' }: { label?: string }) => (
  <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-muted-foreground" role="status">
    <Spinner className="h-3.5 w-3.5" />
    {label}
  </div>
);

export const EmptyState = ({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
    {icon ? (
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
        {icon}
      </div>
    ) : null}
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description ? <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted-foreground">{description}</p> : null}
    </div>
    {action}
  </div>
);

export const PageHeader = ({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) => (
  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
    <div className="space-y-1.5">
      {eyebrow ? (
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{eyebrow}</p>
      ) : null}
      <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] sm:text-[26px]">{title}</h1>
      {description ? <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p> : null}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </div>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="rounded-xl border border-destructive/25 bg-destructive/[0.06] px-4 py-3.5 text-sm">
    <p className="text-foreground">{message}</p>
    {onRetry ? (
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 text-[13px] font-medium text-destructive underline underline-offset-4 hover:opacity-80"
      >
        Try again
      </button>
    ) : null}
  </div>
);
