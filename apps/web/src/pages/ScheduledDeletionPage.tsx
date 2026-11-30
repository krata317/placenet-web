import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Logo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { useCurrentUser, useLogout } from '@/hooks/useAuth';
import { api, errorMessage } from '@/lib/api';

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The only screen a scheduled account can open. It explains the date, and —
 * for recruiters and institutes, who scheduled the deletion themselves — offers
 * a way back.
 */
export const ScheduledDeletionPage = () => {
  const { user } = useCurrentUser();
  const logout = useLogout();
  const queryClient = useQueryClient();

  const cancel = useMutation({
    mutationFn: () => api.post<{ ok: boolean }>('/settings/deletion/cancel'),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  if (!user?.deletionScheduledAt) return null;

  const canRestore = user.role !== 'STUDENT';
  const instituteClosing = user.deletionSource === 'INSTITUTE_CLOSED';

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border/60">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Logo />
          </Link>
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-16">
        <div className="rounded-2xl border border-border bg-card p-7 shadow-soft">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Account</p>
          <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.02em]">
            This account is scheduled for deletion
          </h1>
          <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
            It will be deleted on{' '}
            <span className="font-medium text-foreground">{formatDate(user.deletionScheduledAt)}</span>. Until then
            nothing is removed.
          </p>

          {cancel.isError ? <Alert tone="error" className="mt-4">{errorMessage(cancel.error)}</Alert> : null}

          {canRestore ? (
            <>
              <Button className="mt-6 w-full" size="lg" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
                {cancel.isPending ? <Spinner /> : null}
                Keep my account
              </Button>
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                Restoring cancels the scheduled deletion. Nothing is lost.
              </p>
            </>
          ) : (
            <div className="mt-6 rounded-xl border border-border/70 bg-muted/40 px-4 py-3 text-[12px] leading-relaxed text-muted-foreground">
              {instituteClosing
                ? "Your institute is closing its Placenet workspace, and student accounts are scheduled with it. Contact your placement team if you think this is a mistake."
                : 'Your placement team scheduled this. Contact them if you think it is a mistake.'}
            </div>
          )}

          <p className="mt-5 text-center text-[12px] text-muted-foreground">
            Signed in by mistake? Use “Sign out” above.
          </p>
        </div>
      </main>
    </div>
  );
};
