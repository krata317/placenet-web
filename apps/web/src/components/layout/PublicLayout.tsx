import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Logo } from '@/components/brand';
import { buttonVariants } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { useCurrentUser, dashboardPathFor } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const links = [
  { to: '/register/institute', label: 'For institutes' },
  { to: '/register/recruiter', label: 'For recruiters' },
  { to: '/register/student', label: 'For students' },
];

export const PublicLayout = ({ children }: { children: ReactNode }) => {
  const { user } = useCurrentUser();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Audience">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
                    isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {user ? (
              <Link to={dashboardPathFor(user.role)} className={cn(buttonVariants({ size: 'sm' }))}>
                Open dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden rounded-lg px-3 py-2 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link to="/register/student" className={cn(buttonVariants({ size: 'sm' }))}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">{children}</div>

      <footer className="border-t border-border/70 bg-card/40">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <div className="flex flex-col gap-10 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-xs space-y-3">
              <Logo />
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                A shared workspace for campus hiring — from the first request to the final shortlist.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-10 sm:gap-16">
              <div className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Get started</p>
                <ul className="space-y-2 text-[13px]">
                  <li>
                    <Link to="/register/student" className="text-muted-foreground transition-colors hover:text-foreground">
                      Students
                    </Link>
                  </li>
                  <li>
                    <Link to="/register/recruiter" className="text-muted-foreground transition-colors hover:text-foreground">
                      Recruiters
                    </Link>
                  </li>
                  <li>
                    <Link to="/register/institute" className="text-muted-foreground transition-colors hover:text-foreground">
                      Institutes
                    </Link>
                  </li>
                </ul>
              </div>
              <div className="space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Account</p>
                <ul className="space-y-2 text-[13px]">
                  <li>
                    <Link to="/login" className="text-muted-foreground transition-colors hover:text-foreground">
                      Sign in
                    </Link>
                  </li>
                  <li>
                    <Link to="/forgot-password" className="text-muted-foreground transition-colors hover:text-foreground">
                      Reset password
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-border/60 pt-6 text-[12px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Placenet. All rights reserved.</p>
            <p>Built for placement teams, recruiters and students.</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
