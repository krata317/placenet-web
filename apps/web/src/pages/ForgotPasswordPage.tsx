import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import type { Role } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, errorMessage } from '@/lib/api';

const accountTypes: { value: Role; label: string }[] = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'RECRUITER', label: 'Recruiter' },
  { value: 'INSTITUTE_ADMIN', label: 'Institute' },
];

const isRole = (value: string | null): value is Role =>
  value === 'STUDENT' || value === 'RECRUITER' || value === 'INSTITUTE_ADMIN';

/** The platform administrator reaches this page from its own sign-in screen. */
const isAdminRole = (value: string | null): value is 'PLACENET_ADMIN' => value === 'PLACENET_ADMIN';

export const ForgotPasswordPage = () => {
  const [params] = useSearchParams();
  const initialRole = params.get('role');
  const [role, setRole] = useState<Role>(
    isAdminRole(initialRole) ? 'PLACENET_ADMIN' : isRole(initialRole) ? initialRole : 'STUDENT',
  );
  const adminFlow = role === 'PLACENET_ADMIN';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);

  const request = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; message: string }>('/auth/password-reset/request', { email, role }),
    onSuccess: (data) => setSent(data.message),
  });

  return (
    <AuthShell
      title="Reset your password"
      subtitle="We'll email you a secure link to choose a new one."
      footer={
        <p>
          Remembered it?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Back to sign in
          </Link>
        </p>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success" title="Check your inbox">
            {sent}
          </Alert>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            The link is valid for 30 minutes. If it hasn't arrived in a few minutes, check your spam folder before
            requesting another.
          </p>
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            request.mutate();
          }}
        >
          {request.isError ? <Alert tone="error">{errorMessage(request.error)}</Alert> : null}

          <div className="space-y-2">
            <p className="text-[13px] font-medium text-foreground">Account type</p>
            {adminFlow ? null : (
              <Segmented value={role} options={accountTypes} onChange={setRole} className="grid w-full grid-cols-3" />
            )}
          </div>

          <Field label="Email address" htmlFor="email" required>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoFocus
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" disabled={request.isPending || email.trim().length === 0}>
            {request.isPending ? <Spinner /> : null}
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  );
};
