import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { MailCheck, MapPin } from 'lucide-react';
import type { InstitutionLookup, RegistrationStartResult } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { OtpInput } from '@/components/ui/otp-input';
import { AuthShell } from '@/components/shared/AuthShell';
import { StepTrail } from '@/components/shared/StepTrail';
import { api, errorMessage } from '@/lib/api';

type Step = 'details' | 'code' | 'sent';

const steps = ['Institution', 'Verify email', 'Finish'];

/**
 * Institute sign-up in two steps: the AISHE code is checked against the bundled
 * directory first, then the contact mailbox is verified with a one-time code.
 * Nothing is created until the emailed single-use link is completed.
 */
export const InstituteRegisterPage = () => {
  const [step, setStep] = useState<Step>('details');
  const [aisheCode, setAisheCode] = useState('');
  const [email, setEmail] = useState('');
  const [pendingId, setPendingId] = useState('');
  const [otp, setOtp] = useState('');
  const [lookup, setLookup] = useState<InstitutionLookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Show the official record as soon as a complete-looking code is typed.
  useEffect(() => {
    const code = aisheCode.trim();
    if (code.length < 4) {
      setLookup(null);
      setLookupError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .get<{ institution: InstitutionLookup | null }>(`/registrations/institutions/lookup?code=${encodeURIComponent(code)}`)
        .then((result) => {
          if (cancelled) return;
          setLookup(result.institution);
          setLookupError(result.institution ? null : "We couldn't find that code. Check it and try again.");
        })
        .catch(() => {
          if (!cancelled) setLookupError("We couldn't check that code right now.");
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [aisheCode]);

  const start = useMutation({
    mutationFn: () => api.post<RegistrationStartResult>('/registrations/institute/start', { aisheCode, email }),
    onSuccess: (result) => {
      setPendingId(result.pendingId);
      setStep('code');
    },
  });

  const verify = useMutation({
    mutationFn: () => api.post('/registrations/institute/verify', { pendingId, code: otp }),
    onSuccess: () => setStep('sent'),
  });

  const resend = useMutation({
    mutationFn: () => api.post('/registrations/institute/resend', { pendingId }),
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
              Open the link to create your administrator account and set up the placement workspace.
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
      title="Bring your institute to Placenet"
      subtitle="Confirm your institution, then your email. It takes about two minutes."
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

        <Field label="AISHE code" htmlFor="aisheCode" hint="You'll find it on your AISHE certificate." required>
          <Input
            id="aisheCode"
            value={aisheCode}
            onChange={(event) => setAisheCode(event.target.value.toUpperCase())}
            placeholder="C-6560"
            autoComplete="off"
            spellCheck={false}
            className="font-mono tracking-wide"
            autoFocus
          />
        </Field>

        {lookup ? (
          <div className="flex items-start gap-3 rounded-xl border border-success/25 bg-success/[0.07] px-4 py-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
              <MapPin className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-foreground">{lookup.name}</p>
              <p className="text-[12px] text-muted-foreground">
                {lookup.district}, {lookup.state} · {lookup.aisheCode}
              </p>
            </div>
          </div>
        ) : lookupError ? (
          <p className="text-xs font-medium text-destructive">{lookupError}</p>
        ) : null}

        <Field label="Placement cell email" htmlFor="email" hint="We'll send your verification code here." required>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>

        <Button type="submit" size="lg" className="w-full" disabled={start.isPending || !lookup}>
          {start.isPending ? <Spinner /> : null}
          Send code
        </Button>
      </form>
    </AuthShell>
  );
};
