import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AuthUser, Role } from '@placenet/shared';
import { loginSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { AuthShell } from '@/components/shared/AuthShell';
import { api, ApiError, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';
import { dashboardPathFor, meQueryKey } from '@/hooks/useAuth';

type RoleTab = 'STUDENT' | 'RECRUITER' | 'INSTITUTE_ADMIN';

type LoginForm = { identifier: string; password: string; rememberMe?: boolean };

const tabs: { value: RoleTab; label: string }[] = [
  { value: 'STUDENT', label: 'Student' },
  { value: 'RECRUITER', label: 'Recruiter' },
  { value: 'INSTITUTE_ADMIN', label: 'Institute' },
];

export const LoginPage = () => {
  const [role, setRole] = useState<RoleTab>('STUDENT');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const expired = params.get('expired') === '1';
  const deletionScheduled = params.get('deletion') === 'scheduled';
  const location = useLocation();

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<LoginForm>({
    resolver: resolver<LoginForm>(loginSchema.omit({ role: true })),
    defaultValues: { identifier: '', password: '', rememberMe: false },
  });

  const mutation = useMutation({
    mutationFn: (values: LoginForm) =>
      api.post<{ user: AuthUser }>('/auth/login', {
        identifier: values.identifier,
        password: values.password,
        role: role as Role,
        rememberMe: values.rememberMe ?? false,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(meQueryKey, data.user);
      // Return the visitor to the page that sent them here, but only when that
      // page belongs to the portal they just signed into — otherwise a student
      // would land on /unauthorized after following an institute link.
      const home = dashboardPathFor(data.user.role);
      const intended = (location.state as { from?: string } | null)?.from;
      const destination = intended && (intended === home || intended.startsWith(`${home}/`)) ? intended : home;
      navigate(destination, { replace: true });
    },
    onError: (error) => {
      applyFieldErrors(error, setError);
    },
  });

  const onSubmit = (values: LoginForm) => mutation.mutate(values);

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your workspace."
      footer={
        <p>
          New to Placenet?{' '}
          <Link to="/register/student" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Create an account
          </Link>
        </p>
      }
    >
      <Segmented
        value={role}
        options={tabs}
        onChange={setRole}
        className="mb-6 grid w-full grid-cols-3"
      />

      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {deletionScheduled ? (
          <Alert tone="info" title="Deletion scheduled">
            Your account is scheduled for deletion. Sign in before the date in your email if you want to keep it.
          </Alert>
        ) : null}

        {expired ? (
          <Alert tone="info" title="You've been signed out">
            For your security, this session has ended. Sign in to pick up where you left off.
          </Alert>
        ) : null}

        {mutation.isError && !(mutation.error instanceof ApiError && mutation.error.fieldErrors.length > 0) ? (
          <Alert tone="error">{errorMessage(mutation.error)}</Alert>
        ) : null}

        <Field
          label={role === 'STUDENT' ? 'Email address' : 'Email or username'}
          htmlFor="identifier"
          error={errors.identifier?.message}
          required
        >
          <Input id="identifier" autoComplete="username" autoFocus {...register('identifier')} />
        </Field>

        <Field label="Password" htmlFor="password" error={errors.password?.message} required>
          <PasswordInput id="password" autoComplete="current-password" {...register('password')} />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="rememberMe" className="flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground">
            <input
              id="rememberMe"
              type="checkbox"
              className="h-4 w-4 rounded-[5px] border-input accent-primary"
              {...register('rememberMe')}
            />
            Keep me signed in
          </label>
          <Link to={`/forgot-password?role=${role}`} className="text-[13px] font-medium text-foreground hover:text-primary">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner /> : null}
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
};
