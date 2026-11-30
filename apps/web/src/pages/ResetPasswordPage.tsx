import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { PasswordResetContext } from '@placenet/shared';
import { passwordSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, PasswordInput } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, errorMessage } from '@/lib/api';

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export const ResetPasswordPage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);

  const context = useQuery({
    queryKey: ['reset-context', token],
    queryFn: () =>
      api.get<PasswordResetContext>(`/auth/password-reset/context?token=${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });

  const restore = useMutation({
    mutationFn: () => api.post<{ ok: boolean }>('/auth/password-reset/restore', { token }),
    onSuccess: () => context.refetch(),
  });

  const complete = useMutation({
    mutationFn: () => api.post('/auth/password-reset/complete', { token, password }),
    onSuccess: () => setDone(true),
  });

  if (!token) {
    return (
      <AuthShell title="This link is incomplete" subtitle="Open the reset link from your email exactly as it was sent.">
        <Link to="/forgot-password" className="text-[13px] font-medium text-foreground underline underline-offset-4">
          Request a new link
        </Link>
      </AuthShell>
    );
  }

  if (context.isLoading) {
    return (
      <AuthShell title="Checking your link" subtitle="One moment.">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Spinner /> Verifying the link
        </div>
      </AuthShell>
    );
  }

  if (context.isError || context.data?.state === 'INVALID') {
    return (
      <AuthShell
        title="This link has expired"
        subtitle="Reset links work once and only for a short while."
        footer={
          <Link to="/forgot-password" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Request a new link
          </Link>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Ask for a fresh link and open it straight away.
        </p>
      </AuthShell>
    );
  }

  // A scheduled account has to come back before its password can change.
  if (context.data?.state === 'SCHEDULED' && context.data.deletionScheduledAt) {
    const isStudent = context.data.role === 'STUDENT';
    return (
      <AuthShell
        title="Restore your account first"
        subtitle={`Scheduled for deletion on ${formatDate(context.data.deletionScheduledAt)}.`}
        footer={
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Back to sign in
          </Link>
        }
      >
        <div className="space-y-5">
          {restore.isError ? <Alert tone="error">{errorMessage(restore.error)}</Alert> : null}

          {isStudent ? (
            <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
              Your placement team scheduled this account for deletion. Ask them to restore it, then open this link again.
            </div>
          ) : (
            <>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Your account is scheduled for deletion, so its password can't be changed yet. Restore it and you can
                choose a new password right away.
              </p>
              <Button size="lg" className="w-full" onClick={() => restore.mutate()} disabled={restore.isPending}>
                {restore.isPending ? <Spinner /> : null}
                Restore my account
              </Button>
              <p className="text-[12px] leading-relaxed text-muted-foreground">
                Restoring cancels the scheduled deletion. Nothing is lost.
              </p>
            </>
          )}
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell
        title="Password updated"
        subtitle="You can now sign in with your new password."
        footer={
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Go to sign in
          </Link>
        }
      >
        <Alert tone="success">Your password has been changed and this link can no longer be used.</Alert>
      </AuthShell>
    );
  }

  const mismatch = confirm.length > 0 && confirm !== password;
  // The same rule the API applies, so the message never disagrees with the server.
  const passwordCheck = passwordSchema.safeParse(password);
  const passwordError = password.length > 0 && !passwordCheck.success ? passwordCheck.error.issues[0]?.message : undefined;

  return (
    <AuthShell title="Choose a new password" subtitle="Make it something you haven't used before.">
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (password !== confirm) return;
          complete.mutate();
        }}
      >
        {complete.isError ? <Alert tone="error">{errorMessage(complete.error)}</Alert> : null}

        <Field label="New password" htmlFor="password" error={passwordError} hint="At least 8 characters." required>
          <PasswordInput
            id="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            autoFocus
          />
        </Field>

        <Field label="Confirm password" htmlFor="confirm" error={mismatch ? 'The passwords do not match' : undefined} required>
          <PasswordInput
            id="confirm"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={complete.isPending || !passwordCheck.success || mismatch}>
          {complete.isPending ? <Spinner /> : null}
          Update password
        </Button>
      </form>
    </AuthShell>
  );
};
