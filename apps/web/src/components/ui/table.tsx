import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const TableWrap = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('w-full overflow-x-auto rounded-2xl border border-border bg-card shadow-soft', className)} {...props} />
);

export const Table = ({ className, ...props }: HTMLAttributes<HTMLTableElement>) => (
  <table className={cn('w-full border-collapse text-sm', className)} {...props} />
);

export const THead = ({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) => (
  <thead className={cn('border-b border-border/70 bg-muted/40 text-left', className)} {...props} />
);

export const TBody = ({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) => (
  <tbody className={cn('divide-y divide-border/60', className)} {...props} />
);

export const TR = ({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) => (
  <tr className={cn('transition-colors duration-150 hover:bg-muted/40', className)} {...props} />
);

export const TH = ({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th
    className={cn(
      'whitespace-nowrap px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground',
      className,
    )}
    {...props}
  />
);

export const TD = ({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn('px-5 py-4 align-middle text-foreground', className)} {...props} />
);
