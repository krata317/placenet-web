import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AuthUser } from '@placenet/shared';
import { loginSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/form';
import { AuthShell } from '@/components/shared/AuthShell';
import { LoginChallengeForm } from '@/components/shared/LoginChallengeForm';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';
import { meQueryKey } from '@/hooks/useAuth';

type AdminLoginForm = { identifier: string; password: string };

type LoginResponse =
  | { status: 'OK'; user: AuthUser }
  | { status: 'OTP_REQUIRED'; challengeId: string; email: string; expiresAt: string };

/**
 * The platform administrator signs in here rather than through the public
 * three-tab form, so the portal is not advertised to students and recruiters.
 */
export const AdminLoginPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [challenge, setChallenge] = useState<{ id: string; email: string } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
  } = useForm<AdminLoginForm>({
    resolver: resolver<AdminLoginForm>(loginSchema.omit({ role: true, rememberMe: true })),
    defaultValues: { identifier: '', password: '' },
  });

  const finish = (user: AuthUser) => {
    queryClient.setQueryData(meQueryKey, user);
    navigate('/admin', { replace: true });
  };

  const mutation = useMutation({
    mutationFn: (values: AdminLoginForm) =>
      api.post<LoginResponse>('/auth/login', {
        identifier: values.identifier,
        password: values.password,
        role: 'PLACENET_ADMIN',
      }),
    onSuccess: (data) => {
      if (data.status === 'OTP_REQUIRED') {
        setChallenge({ id: data.challengeId, email: data.email });
        return;
      }
      finish(data.user);
    },
    onError: (error) => {
      applyFieldErrors(error, setError);
    },
  });

  return (
    <AuthShell
      title={challenge ? 'One more step' : 'Placenet administrator'}
      subtitle={
        challenge
          ? 'Confirm it is you with the code we emailed.'
          : 'Approve institutes and recruiters, and keep an eye on the platform.'
      }
      footer={
        <p>
          Not an administrator?{' '}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4 hover:text-primary">
            Go to sign in
          </Link>
        </p>
      }
    >
      {challenge ? (
        <LoginChallengeForm
          challengeId={challenge.id}
          email={challenge.email}
          onVerified={finish}
          onBack={() => {
            setChallenge(null);
            mutation.reset();
          }}
        />
      ) : (
        <form className="space-y-5" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
          {mutation.isError ? <Alert tone="error">{errorMessage(mutation.error)}</Alert> : null}

          <Field label="Email or username" htmlFor="identifier" error={errors.identifier?.message} required>
            <Input id="identifier" autoComplete="username" autoFocus {...register('identifier')} />
          </Field>

          <Field label="Password" htmlFor="password" error={errors.password?.message} required>
            <PasswordInput id="password" autoComplete="current-password" {...register('password')} />
          </Field>

          <div className="flex justify-end">
            <Link
              to="/forgot-password?role=PLACENET_ADMIN"
              className="text-[13px] font-medium text-foreground hover:text-primary"
            >
              Forgot password?
            </Link>
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
            {mutation.isPending ? <Spinner /> : null}
            Sign in
          </Button>
        </form>
      )}
    </AuthShell>
  );
};
