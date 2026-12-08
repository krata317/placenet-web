import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * The Placenet mark.
 *
 * A P drawn as one folded form: a straight stem and a true half-ellipse bowl on
 * a 32-unit grid, split by a single seam at the bowl's waist. Above the seam
 * the letter faces the light; below it the bowl turns away, so the lower quarter
 * reads as the shadowed side of the same surface rather than a separate block.
 * The stem carries the light down into an indigo foot.
 *
 * Every arc leaves its neighbour tangentially and the tones sit mid-range, so
 * the mark stays crisp and legible from a 16-pixel tab icon to a 200-pixel
 * lockup, on warm paper and on ink alike.
 *
 * The artwork is identical to `public/favicon.svg`; gradient ids are generated
 * per instance so several marks can share a page without colliding.
 */
export const LogoMark = ({ className }: { className?: string }) => {
  const uid = useId().replace(/:/g, '');
  const head = `pn-head-${uid}`;
  const body = `pn-body-${uid}`;
  const bowl = `pn-bowl-${uid}`;

  return (
    <svg
      viewBox="4.6 2.2 22.6 28"
      className={cn('shrink-0', className)}
      role="img"
      aria-label="Placenet"
    >
      <defs>
        <linearGradient id={head} x1="7.4" y1="4.2" x2="22" y2="11.4" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9BBBFD" />
          <stop offset="1" stopColor="#5A82F5" />
        </linearGradient>
        <linearGradient id={body} x1="9.5" y1="11.7" x2="12" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4468EE" />
          <stop offset="0.55" stopColor="#3554DE" />
          <stop offset="1" stopColor="#5544DC" />
        </linearGradient>
        <linearGradient id={bowl} x1="15.4" y1="11.7" x2="24.8" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4666E8" />
          <stop offset="1" stopColor="#3448CC" />
        </linearGradient>
      </defs>
      <path fill={`url(#${head})`} d="M7.4 5.2A1 1 0 0 1 8.4 4.2H15.4A9.4 7.4 0 0 1 24.8 11.43L19.79 11.43A4.4 3.4 0 0 0 15.4 8.2V11.43H7.4Z" />
      <path fill={`url(#${body})`} d="M7.4 11.77H15.4V28H9.6A2.2 2.2 0 0 1 7.4 25.8Z" />
      <path fill={`url(#${bowl})`} d="M15.4 19A9.4 7.4 0 0 0 24.8 11.77L19.79 11.77A4.4 3.4 0 0 1 15.4 15Z" />
    </svg>
  );
};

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
    <LogoMark className={cn('h-8 w-auto', markClassName)} />
    <span className="min-w-0 leading-none">
      <span className={cn('block text-[15px] font-semibold tracking-[-0.03em] text-foreground', wordmarkClassName)}>
        Placenet
      </span>
      {subtitle ? <span className="mt-1 block truncate text-[11px] text-muted-foreground">{subtitle}</span> : null}
    </span>
  </span>
);
