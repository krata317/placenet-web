import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import type { RegistrationLinkInfo } from '@placenet/shared';
import { Alert, LoadingState, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput, Textarea } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, errorMessage } from '@/lib/api';

export const RecruiterCompletePage = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const [contactPersonName, setContactPersonName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [result, setResult] = useState<{ companyName: string; emailSent: boolean } | null>(null);

  const info = useQuery({
    queryKey: ['registration', 'link', token],
    queryFn: () => api.get<RegistrationLinkInfo>(`/registrations/link?token=${encodeURIComponent(token)}`),
    enabled: token.length > 20,
    retry: false,
  });

  const complete = useMutation({
    mutationFn: () =>
      api.post<{ companyName: string; emailSent: boolean }>('/registrations/recruiter/complete', {
        token,
        contactPersonName,
        contactPhone,
        username,
        password,
        website: website || null,
        description: description || null,
      }),
    onSuccess: (data) => setResult(data),
  });

  if (!token) {
    return (
      <AuthShell title="This link is incomplete" subtitle="Open the link from your email exactly as it was sent.">
        <Link to="/register/recruiter" className="text-[13px] font-medium text-foreground underline underline-offset-4">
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
        <Link to="/register/recruiter" className="text-[13px] font-medium text-foreground underline underline-offset-4">
          Start the registration again
        </Link>
      </AuthShell>
    );
  }

  if (result) {
    return (
      <AuthShell
        title="Your account is ready"
        subtitle={`${result.companyName} can now send hiring requests to any institute on Placenet.`}
        footer={
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Go to sign in
          </Link>
        }
      >
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted/30 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <MailCheck className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">You can sign in now</p>
            <p className="mx-auto max-w-xs text-[13px] leading-relaxed text-muted-foreground">
              Use your username or email with the password you just chose.
            </p>
          </div>
        </div>
        {result.emailSent ? null : (
          <p className="mt-4 text-[12px] text-muted-foreground">We couldn't send the confirmation email, but your account is active.</p>
        )}
      </AuthShell>
    );
  }

  const data = info.data as RegistrationLinkInfo;

  return (
    <AuthShell
      title="Set up your recruiter account"
      subtitle={`${data.companyName ?? 'Your company'} · ${data.email}`}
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
          <Field label="Contact person" htmlFor="contactPersonName" required>
            <Input
              id="contactPersonName"
              value={contactPersonName}
              onChange={(event) => setContactPersonName(event.target.value)}
              autoComplete="name"
            />
          </Field>
          <Field label="Contact phone" htmlFor="contactPhone" required>
            <Input id="contactPhone" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" htmlFor="username" hint="Used to sign in." required>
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

        <Field label="Company website" htmlFor="website" hint="Optional">
          <Input id="website" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://" />
        </Field>

        <Field label="About the company" htmlFor="description" hint="Optional. Shown to institutes when they review your requests.">
          <Textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What your team builds, and the kind of early-career talent you look for."
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={complete.isPending}>
          {complete.isPending ? <Spinner /> : null}
          Create my account
        </Button>
      </form>
    </AuthShell>
  );
};
