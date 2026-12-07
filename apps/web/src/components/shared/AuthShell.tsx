import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Logo } from '@/components/brand';

const highlights = [
  'Institutes verified against the official directory',
  'Structured hiring requests, not email threads',
  'Shortlists built on real academic records',
];

/** Shared frame for sign-in, registration and password pages. */
export const AuthShell = ({
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) => (
  // On a large screen the frame is exactly one viewport tall and only the form
  // column scrolls, so the brand panel never moves while a long form is filled
  // in. On a phone there is no panel, so the page scrolls as usual.
  <div className="grid min-h-screen lg:h-screen lg:overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
    <div className="flex flex-col overflow-y-auto px-5 py-8 sm:px-10">
      <Link to="/" className="w-fit rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Logo />
      </Link>

      <div className="flex flex-1 items-center justify-center py-10">
        <div className={wide ? 'w-full max-w-xl' : 'w-full max-w-[400px]'}>
          <div className="space-y-1.5">
            <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] text-foreground">{title}</h1>
            {subtitle ? <p className="text-[13px] leading-relaxed text-muted-foreground">{subtitle}</p> : null}
          </div>

          <div className="mt-8">{children}</div>

          {footer ? <div className="mt-7 text-[13px] text-muted-foreground">{footer}</div> : null}
        </div>
      </div>

      <p className="text-[12px] text-muted-foreground">© {new Date().getFullYear()} Placenet</p>
    </div>

    {/* Brand panel: hidden on small screens, where the form needs the full width. */}
    <div className="relative hidden h-full overflow-hidden border-l border-border bg-muted/30 lg:block">
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-70" aria-hidden />
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-[420px]" aria-hidden />

      <div className="relative flex h-full flex-col justify-center p-12 xl:p-16">
        <div className="max-w-md space-y-6">
          <h2 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.04em] text-foreground">
            Placement,
            <br />
            <span className="font-display font-normal italic text-muted-foreground">handled.</span>
          </h2>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            One shared record of every request, review and shortlist — so nothing gets lost between the inbox and the
            offer letter.
          </p>

          <ul className="space-y-3 pt-2">
            {highlights.map((item) => (
              <li key={item} className="flex items-start gap-3 text-[13px] text-muted-foreground">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <Check className="h-2.5 w-2.5 text-primary" strokeWidth={3} />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="absolute bottom-10 left-12 text-[12px] text-muted-foreground xl:left-16">
          Built for placement teams, recruiters and students.
        </p>
      </div>
    </div>
  </div>
);
