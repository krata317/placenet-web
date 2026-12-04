import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import type { InstituteSummary, OnboardingSubmitResult } from '@placenet/shared';
import { studentOnboardingSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput, Select } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';

type StudentRegisterForm = {
  fullName: string;
  rollNumber: string;
  email: string;
  password: string;
  confirmPassword: string;
  gender: 'MALE' | 'FEMALE' | '';
  resumeUrl: string;
  instituteId: string;
  studentCode: string;
};

/**
 * The server never sees `confirmPassword`; it exists only so the browser can
 * catch a typo before the request is filed.
 */
const registrationFormSchema = studentOnboardingSchema
  .extend({ confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  });

export const StudentRegisterPage = () => {
  const [sent, setSent] = useState<{ result: OnboardingSubmitResult; instituteName: string; email: string } | null>(null);

  const institutes = useQuery({
    queryKey: ['institutes', 'public'],
    queryFn: () => api.get<{ items: InstituteSummary[] }>('/institutes').then((response) => response.items),
    staleTime: 60_000,
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<StudentRegisterForm>({
    resolver: resolver<StudentRegisterForm>(registrationFormSchema),
    defaultValues: {
      fullName: '',
      rollNumber: '',
      email: '',
      password: '',
      confirmPassword: '',
      gender: '',
      resumeUrl: '',
      instituteId: '',
      studentCode: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: StudentRegisterForm) => {
      const parsed = studentOnboardingSchema.parse({
        fullName: values.fullName,
        rollNumber: values.rollNumber,
        email: values.email,
        password: values.password,
        gender: values.gender,
        resumeUrl: values.resumeUrl,
        instituteId: values.instituteId,
        studentCode: values.studentCode,
      });
      return api.post<OnboardingSubmitResult>('/auth/onboarding', parsed);
    },
    onSuccess: (result, values) => {
      const institute = (institutes.data ?? []).find((item) => item.id === values.instituteId);
      setSent({ result, instituteName: institute?.name ?? 'your institute', email: values.email });
    },
    onError: (error) => {
      applyFieldErrors(error, setError);
    },
  });

  const onSubmit = (values: StudentRegisterForm) => mutation.mutate(values);
  const list = institutes.data ?? [];

  if (sent) {
    return (
      <AuthShell
        title="Request sent"
        subtitle={`${sent.instituteName} · ${sent.email}`}
        footer={
          <p>
            Already approved?{' '}
            <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
              Sign in
            </Link>
          </p>
        }
      >
        <div className="space-y-4">
          <Alert tone="success" title="Your placement team has it">
            They'll review your request and email you as soon as there is a decision.
          </Alert>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            You can close this page. Once you're approved, sign in with this email address and the password you just
            chose.
          </p>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            If nobody reviews it within 14 days, the request closes on its own and you can apply again.
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your student account"
      subtitle="Your placement team reviews each request before the account opens."
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Sign in
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {mutation.isError ? <Alert tone="error">{errorMessage(mutation.error)}</Alert> : null}

        <Field label="Institute" htmlFor="instituteId" error={errors.instituteId?.message} required>
          {institutes.isLoading ? (
            <div className="flex h-10 items-center gap-2 rounded-lg border border-input bg-card px-3.5 text-sm text-muted-foreground">
              <Spinner /> Loading institutes
            </div>
          ) : list.length === 0 ? (
            <Alert tone="warning" title="No institute has joined yet">
              Ask your placement cell to register your institute first.
            </Alert>
          ) : (
            <Select id="instituteId" defaultValue="" required {...register('instituteId')}>
              <option value="" disabled>
                Select your institute
              </option>
              {list.map((institute) => (
                <option key={institute.id} value={institute.id}>
                  {institute.name} · {institute.state}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field
          label="Institute code"
          htmlFor="studentCode"
          error={errors.studentCode?.message}
          hint="Ask your placement cell if you don't have it."
          required
        >
          <Input
            id="studentCode"
            autoComplete="off"
            spellCheck={false}
            className="font-mono tracking-wide"
            {...register('studentCode')}
          />
        </Field>

        <div className="space-y-5 border-t border-border/70 pt-5">
          <Field label="Full name" htmlFor="fullName" error={errors.fullName?.message} required>
            <Input id="fullName" autoComplete="name" {...register('fullName')} />
          </Field>

          <Field
            label="Gender"
            htmlFor="gender"
            error={errors.gender?.message}
            hint="Recruiters can invite female applicants only for some roles, so this is required."
            required
          >
            <Select id="gender" {...register('gender')}>
              <option value="" disabled>
                Select your gender
              </option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </Field>

          <Field
            label="Registration number"
            htmlFor="rollNumber"
            error={errors.rollNumber?.message}
            hint="The roll number your institute uses for you."
            required
          >
            <Input
              id="rollNumber"
              autoComplete="off"
              spellCheck={false}
              className="font-mono tracking-wide"
              {...register('rollNumber')}
            />
          </Field>

          <Field label="Email address" htmlFor="email" error={errors.email?.message} required>
            <Input id="email" type="email" autoComplete="email" {...register('email')} />
          </Field>

          <Field
            label="Resume link"
            htmlFor="resumeUrl"
            error={errors.resumeUrl?.message}
            hint="A link anyone can open — Google Drive, Dropbox or your own site. Share it so it needs no sign-in."
            required
          >
            <Input id="resumeUrl" type="url" placeholder="https://drive.google.com/…" {...register('resumeUrl')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="password" error={errors.password?.message} required>
            <PasswordInput id="password" autoComplete="new-password" {...register('password')} />
          </Field>
          <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
            <PasswordInput id="confirmPassword" autoComplete="new-password" {...register('confirmPassword')} />
          </Field>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          Send request
        </Button>
      </form>
    </AuthShell>
  );
};
