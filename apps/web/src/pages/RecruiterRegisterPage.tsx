import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import type { RegistrationStartResult } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { OtpInput } from '@/components/ui/otp-input';
import { AuthShell } from '@/components/shared/AuthShell';
import { StepTrail } from '@/components/shared/StepTrail';
import { api, errorMessage } from '@/lib/api';

type Step = 'details' | 'code' | 'sent';

const steps = ['Company', 'Verify email', 'Finish'];

/**
 * Recruiter sign-up. No institute is chosen here: a recruiter account is
 * independent and can send requests to any registered institute later.
 */
export const RecruiterRegisterPage = () => {
  const [step, setStep] = useState<Step>('details');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [pendingId, setPendingId] = useState('');
  const [otp, setOtp] = useState('');

  const start = useMutation({
    mutationFn: () => api.post<RegistrationStartResult>('/registrations/recruiter/start', { companyName, email }),
    onSuccess: (result) => {
      setPendingId(result.pendingId);
      setStep('code');
    },
  });

  const verify = useMutation({
    mutationFn: () => api.post('/registrations/recruiter/verify', { pendingId, code: otp }),
    onSuccess: () => setStep('sent'),
  });

  const resend = useMutation({
    mutationFn: () => api.post('/registrations/recruiter/resend', { pendingId }),
  });

  if (step === 'sent') {
    return (
      <AuthShell
        title="Check your inbox"
        subtitle={`We sent a registration link to ${email}.`}
        footer={
          <p>
            Wrong address?{' '}
            <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => setStep('details')}>
              Start again
            </button>
          </p>
        }
      >
        <StepTrail steps={steps} current={2} />
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted/30 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <MailCheck className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground">Email verified</p>
            <p className="mx-auto max-w-xs text-[13px] leading-relaxed text-muted-foreground">
              Open the link to choose your username and password and finish setting up your account.
            </p>
          </div>
        </div>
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
            Wrong address?{' '}
            <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => setStep('details')}>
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
      title="Create a recruiter account"
      subtitle="One account for every campus you hire from."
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

        <Field label="Company name" htmlFor="companyName" hint="The name candidates know you by." required>
          <Input id="companyName" value={companyName} onChange={(event) => setCompanyName(event.target.value)} autoFocus />
        </Field>

        <Field label="Work email" htmlFor="email" hint="We'll send your verification code here." required>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={start.isPending}>
          {start.isPending ? <Spinner /> : null}
          Send code
        </Button>
      </form>
    </AuthShell>
  );
};
