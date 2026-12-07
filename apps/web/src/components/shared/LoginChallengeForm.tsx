import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { AuthUser } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';

/**
 * The second step of a two-factor sign-in. It owns only the code form; opening
 * the session is the page's job, so both sign-in screens can share it.
 */
export const LoginChallengeForm = ({
  challengeId,
  email,
  rememberMe,
  onVerified,
  onBack,
}: {
  challengeId: string;
  email: string;
  /** The choice made on the password step, so it survives the code. */
  rememberMe?: boolean;
  onVerified: (user: AuthUser) => void;
  onBack: () => void;
}) => {
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const verify = useMutation({
    mutationFn: () => api.post<{ user: AuthUser }>('/auth/login/verify', { challengeId, code, rememberMe }),
    onSuccess: (data) => onVerified(data.user),
    onError: () => setCode(''),
  });

  const resend = useMutation({
    mutationFn: () => api.post('/auth/login/resend', { challengeId }),
    onSuccess: () => setNotice('A new code is on its way. It can take a minute to arrive.'),
  });

  const error = verify.error ?? resend.error;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground">Two-factor authentication is on</p>
        <p className="mt-1">
          We emailed a six-digit code to <span className="font-medium text-foreground">{email}</span>. Enter it to
          finish signing in.
        </p>
      </div>

      {error ? <Alert tone="error">{errorMessage(error)}</Alert> : null}
      {notice && !error ? <Alert tone="success">{notice}</Alert> : null}

      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.length === 6) verify.mutate();
        }}
        noValidate
      >
        <Field label="Six-digit code" htmlFor="loginCode" required>
          <Input
            id="loginCode"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className="text-center text-[20px] tracking-[0.4em] tabular-nums"
            autoFocus
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={verify.isPending || code.length !== 6}>
          {verify.isPending ? <Spinner /> : null}
          Verify and sign in
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <button
          type="button"
          onClick={onBack}
          className="font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Use a different account
        </button>
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            resend.mutate();
          }}
          disabled={resend.isPending}
          className="font-medium text-foreground transition-colors hover:text-primary disabled:opacity-50"
        >
          {resend.isPending ? 'Sending…' : 'Send a new code'}
        </button>
      </div>
    </div>
  );
};
