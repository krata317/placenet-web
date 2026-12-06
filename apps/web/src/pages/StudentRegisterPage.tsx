import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import type { OnboardingSubmitResult } from '@placenet/shared';
import { studentOnboardingSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { InstitutePicker, type PickerOption } from '@/components/shared/InstitutePicker';
import { useRegisteredInstitutes } from '@/hooks/useDirectory';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';

type StudentRegisterForm = {
  fullName: string;
  rollNumber: string;
  email: string;
  password: string;
  confirmPassword: string;
  instituteId: string;
};

/**
 * The server never sees `confirmPassword`; it exists only so the browser can
 * catch a typo before the request is filed. Everything else — gender, resume,
 * courses, academics — is collected in the one-time setup after approval.
 */
const registrationFormSchema = studentOnboardingSchema
  .extend({ confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  });

export const StudentRegisterPage = () => {
  const [sent, setSent] = useState<{ instituteName: string; email: string } | null>(null);
  const [selected, setSelected] = useState<PickerOption | null>(null);
  const [query, setQuery] = useState('');

  const institutes = useRegisteredInstitutes(query);
  const options: PickerOption[] = (institutes.data ?? []).map((institute) => ({
    key: institute.id,
    name: institute.name,
    meta: `${institute.district}, ${institute.state}`,
  }));

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    setValue,
  } = useForm<StudentRegisterForm>({
    resolver: resolver<StudentRegisterForm>(registrationFormSchema),
    defaultValues: {
      fullName: '',
      rollNumber: '',
      email: '',
      password: '',
      confirmPassword: '',
      instituteId: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: StudentRegisterForm) => {
      const parsed = studentOnboardingSchema.parse({
        fullName: values.fullName,
        rollNumber: values.rollNumber,
        email: values.email,
        password: values.password,
        instituteId: values.instituteId,
      });
      return api.post<OnboardingSubmitResult>('/auth/onboarding', parsed);
    },
    onSuccess: (_result, values) => {
      setSent({ instituteName: selected?.name ?? 'your institute', email: values.email });
    },
    onError: (error) => {
      applyFieldErrors(error, setError);
    },
  });

  const onSubmit = (values: StudentRegisterForm) => mutation.mutate(values);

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
            chose. The first sign-in asks for your course and academic record.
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

        <div>
          <InstitutePicker
            id="institute"
            options={options}
            selected={selected}
            onSelect={(option) => {
              setSelected(option);
              setValue('instituteId', option.key, { shouldValidate: true });
            }}
            onQueryChange={setQuery}
            isLoading={institutes.isFetching}
            placeholder="Search the institutes on Placenet"
            emptyLabel="No registered institute matches that name"
            error={errors.instituteId?.message}
          />
          {!institutes.isFetching && query.trim().length >= 2 && options.length === 0 ? (
            <p className="mt-1 text-[12px] text-muted-foreground">
              Ask your placement cell to register your institute on Placenet first.
            </p>
          ) : null}
        </div>

        <div className="space-y-5 border-t border-border/70 pt-5">
          <Field label="Full name" htmlFor="fullName" error={errors.fullName?.message} required>
            <Input id="fullName" autoComplete="name" {...register('fullName')} />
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
