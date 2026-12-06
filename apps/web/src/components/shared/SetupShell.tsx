import type { ReactNode } from 'react';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { useCurrentUser, useLogout } from '@/hooks/useAuth';

/**
 * A focused frame for the one-time setup that follows approval. It deliberately
 * has no navigation: the account cannot use the workspace until the form is
 * complete, so offering links elsewhere would only lead to a redirect.
 */
export const SetupShell = ({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) => {
  const { user } = useCurrentUser();
  const logout = useLogout();

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex w-full max-w-3xl flex-col px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <Logo />
          <div className="flex items-center gap-3">
            <p className="hidden text-[13px] text-muted-foreground sm:block">{user?.email}</p>
            <Button variant="ghost" size="sm" onClick={() => logout.mutate()} disabled={logout.isPending}>
              Sign out
            </Button>
          </div>
        </div>

        <div className="mt-10 space-y-1.5">
          <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground sm:text-[28px]">
            {title}
          </h1>
          <p className="max-w-xl text-[13px] leading-relaxed text-muted-foreground">{subtitle}</p>
        </div>

        <div className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-soft sm:p-7">{children}</div>

        <p className="mt-4 text-[12px] text-muted-foreground">
          You only see this once. Everything here can be changed later.
        </p>
      </div>
    </div>
  );
};
