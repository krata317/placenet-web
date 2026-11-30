import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import type { RegistrationLinkInfo } from '@placenet/shared';
import { Alert, LoadingState, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, errorMessage } from '@/lib/api';

export const InstituteCompletePage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [result, setResult] = useState<{ instituteName: string; studentCode: string; emailSent: boolean } | null>(null);

  const info = useQuery({
    queryKey: ['registration', 'link', token],
    queryFn: () => api.get<RegistrationLinkInfo>(`/registrations/link?token=${encodeURIComponent(token)}`),
    enabled: token.length > 20,
    retry: false,
  });

  const complete = useMutation({
    mutationFn: () =>
      api.post<{ instituteName: string; studentCode: string; emailSent: boolean }>('/registrations/institute/complete', {
        token,
        fullName,
        username,
        password,
        contactPhone: contactPhone || null,
        website: website || null,
      }),
    onSuccess: (data) => setResult(data),
  });

  if (!token) {
    return (
      <AuthShell title="This link is incomplete" subtitle="Open the link from your email exactly as it was sent.">
        <Link to="/register/institute" className="text-[13px] font-medium text-foreground underline underline-offset-4">
          Start the registration again
        </Link>
      </AuthShell>
    );
  }

  if (info.isLoading) {
    return (
      <AuthShell title="One moment">
        <LoadingState label="Checking your link" />
      </AuthShell>
    );
  }

  if (info.isError) {
    return (
      <AuthShell title="This link can't be used" subtitle={errorMessage(info.error)}>
        <Link to="/register/institute" className="text-[13px] font-medium text-foreground underline underline-offset-4">
          Start the registration again
        </Link>
      </AuthShell>
    );
  }

  if (result) {
    return (
      <AuthShell
        title={`${result.instituteName} is ready`}
        subtitle={`Your administrator username is ${username}.`}
        footer={
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Go to sign in
          </Link>
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-muted/30 p-5">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5" />
              Institute code
            </div>
            <p className="mt-3 break-all font-mono text-[13px] leading-relaxed text-foreground">{result.studentCode}</p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Share this with your students so they can join. For security, it is shown only once.
              </p>
              <CopyButton value={result.studentCode} />
            </div>
          </div>

          {result.emailSent ? (
            <p className="text-[12px] text-muted-foreground">A copy is on its way to your inbox.</p>
          ) : (
            <Alert tone="warning" title="Save your code now">
              We couldn't email the confirmation, so this is the only copy on screen.
            </Alert>
          )}
        </div>
      </AuthShell>
    );
  }

  const data = info.data as RegistrationLinkInfo;

  return (
    <AuthShell
      title="Set up your administrator account"
      subtitle={`${data.instituteName ?? 'Your institute'} · ${data.email}`}
      wide
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          complete.mutate();
        }}
      >
        {complete.isError ? <Alert tone="error">{errorMessage(complete.error)}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your full name" htmlFor="fullName" required>
            <Input id="fullName" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" />
          </Field>
          <Field label="Contact phone" htmlFor="contactPhone" hint="Optional">
            <Input id="contactPhone" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" htmlFor="username" hint="Lowercase letters, numbers, dots, underscores or hyphens." required>
            <Input
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase())}
              autoComplete="username"
            />
          </Field>
          <Field label="Password" htmlFor="password" hint="At least 8 characters." required>
            <PasswordInput
              id="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
        </div>

        <Field label="Institute website" htmlFor="website" hint="Optional">
          <Input id="website" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://" />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={complete.isPending}>
          {complete.isPending ? <Spinner /> : null}
          Create my account
        </Button>
      </form>
    </AuthShell>
  );
};
