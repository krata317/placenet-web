import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, MailCheck } from 'lucide-react';
import type { RegistrationStartResult, RegistrationSubmitResult, RegistrationVerifyResult } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput, Textarea } from '@/components/ui/form';
import { OtpInput } from '@/components/ui/otp-input';
import { AuthShell } from '@/components/shared/AuthShell';
import { InstitutePicker, type PickerOption } from '@/components/shared/InstitutePicker';
import { StepTrail } from '@/components/shared/StepTrail';
import { useInstituteDirectory } from '@/hooks/useDirectory';
import { api, errorMessage } from '@/lib/api';

type Step = 'details' | 'code' | 'request' | 'sent';

const steps = ['Your institute', 'Verify email', 'Send request'];

/**
 * Institute sign-up. The institute is chosen from the official AISHE directory,
 * the mailbox is verified, and the request then waits for the Placenet team.
 * No account exists until that request is approved.
 */
export const InstituteRegisterPage = () => {
  const [step, setStep] = useState<Step>('details');
  const [selected, setSelected] = useState<PickerOption | null>(null);
  const [query, setQuery] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pendingId, setPendingId] = useState('');
  const [otp, setOtp] = useState('');
  const [requestToken, setRequestToken] = useState('');
  const [description, setDescription] = useState('');

  const directory = useInstituteDirectory(query);

  const options: PickerOption[] = (directory.data ?? []).map((institution) => ({
    key: institution.aisheCode,
    name: institution.name,
    meta: `${institution.district}, ${institution.state} · ${institution.aisheCode}`,
    disabled: institution.registered,
    note: institution.registered ? 'already on Placenet' : undefined,
  }));

  const start = useMutation({
    mutationFn: () =>
      api.post<RegistrationStartResult>('/registrations/institute/start', {
        aisheCode: selected?.key,
        email,
        password,
      }),
    onSuccess: (result) => {
      setPendingId(result.pendingId);
      setStep('code');
    },
  });

  const verify = useMutation({
    mutationFn: () => api.post<RegistrationVerifyResult>('/registrations/institute/verify', { pendingId, code: otp }),
    onSuccess: (result) => {
      setRequestToken(result.requestToken);
      setStep('request');
    },
  });

  const resend = useMutation({
    mutationFn: () => api.post('/registrations/institute/resend', { pendingId }),
  });

  const submit = useMutation({
    mutationFn: () =>
      api.post<RegistrationSubmitResult>('/registrations/institute/request', {
        token: requestToken,
        description: description.trim() === '' ? null : description,
      }),
    onSuccess: () => setStep('sent'),
  });

  const startOver = () => {
    setStep('details');
    setOtp('');
    setRequestToken('');
    setDescription('');
  };

  if (step === 'sent') {
    return (
      <AuthShell
        title="Request sent"
        subtitle={`We are reviewing ${selected?.name ?? 'your institute'}.`}
        footer={
          <p>
            Already approved?{' '}
            <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
              Sign in
            </Link>
          </p>
        }
      >
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted/30 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">The Placenet team has your request</p>
            <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted-foreground">
              We will email {email} as soon as it is decided. If it is approved, sign in with that address and the
              password you just chose.
            </p>
          </div>
        </div>
      </AuthShell>
    );
  }

  if (step === 'request') {
    return (
      <AuthShell
        title="Send your request"
        subtitle="Tell the Placenet team anything that helps them verify your institute."
        footer={
          <p>
            Wrong details?{' '}
            <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={startOver}>
              Start again
            </button>
          </p>
        }
      >
        <StepTrail steps={steps} current={2} />
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            submit.mutate();
          }}
        >
          {submit.isError ? <Alert tone="error">{errorMessage(submit.error)}</Alert> : null}

          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-[13px]">
            <p className="font-medium text-foreground">{selected?.name}</p>
            <p className="text-muted-foreground">{selected?.meta}</p>
            <p className="mt-1 text-muted-foreground">{email}</p>
          </div>

          <Field
            label="Anything we should know?"
            htmlFor="description"
            hint="Optional — for example, who you are at the institute and how to reach you."
          >
            <Textarea
              id="description"
              rows={4}
              value={description}
              maxLength={1000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="I am the placement officer for the 2027 batch…"
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" disabled={submit.isPending}>
            {submit.isPending ? <Spinner /> : null}
            Send request
          </Button>
        </form>
      </AuthShell>
    );
  }

  if (step === 'code') {
    return (
      <AuthShell
        title="Enter your code"
        subtitle={`We sent a 6-digit code to ${email}.`}
        footer={
          <p>
            Wrong details?{' '}
            <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={startOver}>
              Start again
            </button>
          </p>
        }
      >
        <StepTrail steps={steps} current={1} />
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            verify.mutate();
          }}
        >
          {verify.isError ? <Alert tone="error">{errorMessage(verify.error)}</Alert> : null}
          {resend.isSuccess ? <Alert tone="success">A new code is on its way.</Alert> : null}
          {resend.isError ? <Alert tone="error">{errorMessage(resend.error)}</Alert> : null}

          <div className="space-y-2">
            <p className="text-[13px] font-medium text-foreground">Verification code</p>
            <OtpInput value={otp} onChange={setOtp} autoFocus />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={verify.isPending || otp.length !== 6}>
            {verify.isPending ? <Spinner /> : null}
            Verify email
          </Button>

          <Button type="button" variant="ghost" className="w-full" disabled={resend.isPending} onClick={() => resend.mutate()}>
            Resend code
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Bring your institute to Placenet"
      subtitle="Find your institute, confirm your email, then send the request."
      footer={
        <p>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Sign in
          </Link>
        </p>
      }
    >
      <StepTrail steps={steps} current={0} />
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          start.mutate();
        }}
      >
        {start.isError ? <Alert tone="error">{errorMessage(start.error)}</Alert> : null}

        <InstitutePicker
          id="institute"
          options={options}
          selected={selected}
          onSelect={setSelected}
          onQueryChange={setQuery}
          isLoading={directory.isFetching}
        />

        <Field label="Placement cell email" htmlFor="email" hint="We'll send your verification code here." required>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          hint="You will sign in with this once your request is approved."
          required
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={start.isPending || !selected}>
          {start.isPending ? <Spinner /> : null}
          Send code
        </Button>

        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <MailCheck className="h-3.5 w-3.5" />
          The institute must already be in the AISHE directory.
        </p>
      </form>
    </AuthShell>
  );
};
