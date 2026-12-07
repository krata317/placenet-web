import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { recruiterSetupSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form';
import { SetupShell } from '@/components/shared/SetupShell';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';
import { useCurrentUser } from '@/hooks/useAuth';

type SetupValues = {
  username: string;
  contactPersonName: string;
  contactPhone: string;
  description: string;
};

/**
 * The recruiter's first sign-in. The username is required so the account can be
 * signed into by name next time, and the contact details are required because a
 * placement cell has to be able to reach a person.
 */
export const RecruiterSetupPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refetch } = useCurrentUser();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SetupValues>({
    resolver: resolver<SetupValues>(recruiterSetupSchema),
    defaultValues: { username: '', contactPersonName: '', contactPhone: '', description: '' },
  });

  useEffect(() => {
    if (user && !user.needsSetup) navigate('/recruiter', { replace: true });
  }, [user, navigate]);

  const save = useMutation({
    mutationFn: (values: SetupValues) =>
      api.post('/recruiter/setup', {
        username: values.username,
        contactPersonName: values.contactPersonName,
        contactPhone: values.contactPhone,
        description: values.description ? values.description : null,
      }),
    onSuccess: async () => {
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['recruiter'] });
      navigate('/recruiter', { replace: true });
    },
    onError: (error) => {
      if (!applyFieldErrors(error, setError)) {
        setError('username', { type: 'server', message: errorMessage(error) });
      }
    },
  });

  return (
    <SetupShell
      title="Finish setting up your account"
      subtitle={`${user?.displayName ?? 'Your company'} is approved. Choose the username you will sign in with and add the details institutes will see.`}
    >
      <form className="space-y-6" onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
        {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

        <Field
          label="Username"
          htmlFor="username"
          error={errors.username?.message}
          hint="Lowercase letters, numbers, dots, underscores or hyphens."
          required
        >
          <Input id="username" autoComplete="username" spellCheck={false} {...register('username')} autoFocus />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Contact person"
            htmlFor="contactPersonName"
            error={errors.contactPersonName?.message}
            hint="The person a placement cell should ask for."
            required
          >
            <Input id="contactPersonName" autoComplete="name" {...register('contactPersonName')} />
          </Field>
          <Field label="Contact phone" htmlFor="contactPhone" error={errors.contactPhone?.message} required>
            <Input id="contactPhone" inputMode="tel" {...register('contactPhone')} />
          </Field>
        </div>

        <Field
          label="About your company"
          htmlFor="description"
          error={errors.description?.message}
          hint="Optional — what you hire for, and anything a placement team should know."
        >
          <Textarea id="description" rows={4} maxLength={2000} {...register('description')} />
        </Field>

        <div className="flex justify-end border-t border-border/70 pt-5">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : null}
            Finish setup
          </Button>
        </div>
      </form>
    </SetupShell>
  );
};
