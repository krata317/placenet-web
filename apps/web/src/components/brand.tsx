import { cn } from '@/lib/utils';

/**
 * The Placenet mark: a geometric P inside a rounded tile. It is drawn as SVG so
 * it stays crisp at every size and inherits the current accent colour.
 */
export const LogoMark = ({ className }: { className?: string }) => (
  <span
    className={cn(
      'inline-flex items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-xs ring-hairline',
      className,
    )}
  >
    <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none" aria-hidden>
      <path
        d="M8.6 18.4V5.6h5.1a4.15 4.15 0 0 1 0 8.3H8.6"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="15.4" cy="17.2" r="1.45" fill="currentColor" />
    </svg>
  </span>
);

export const Logo = ({
  className,
  markClassName,
  wordmarkClassName,
  subtitle,
}: {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
  subtitle?: string;
}) => (
  <span className={cn('inline-flex items-center gap-2.5', className)}>
    <LogoMark className={cn('h-8 w-8', markClassName)} />
    <span className="min-w-0 leading-none">
      <span className={cn('block text-[15px] font-semibold tracking-[-0.03em] text-foreground', wordmarkClassName)}>
        Placenet
      </span>
      {subtitle ? <span className="mt-1 block truncate text-[11px] text-muted-foreground">{subtitle}</span> : null}
    </span>
  </span>
);
