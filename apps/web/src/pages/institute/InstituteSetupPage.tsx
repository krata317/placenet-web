import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { instituteSetupSchema } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { SetupShell } from '@/components/shared/SetupShell';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';
import { useCurrentUser } from '@/hooks/useAuth';

type SetupValues = {
  fullName: string;
  username: string;
  contactPhone: string;
  website: string;
  scoreType: 'PERCENTAGE' | 'CGPA';
  scoreScale: string;
  courses: { name: string }[];
};

/**
 * The institute's first sign-in: choose the username, set how the institute
 * scores courses, and list the courses students will pick from. None of it is
 * optional except the contact details.
 */
export const InstituteSetupPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refetch } = useCurrentUser();

  const {
    register,
    control,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<SetupValues>({
    resolver: resolver<SetupValues>(instituteSetupSchema),
    defaultValues: {
      fullName: '',
      username: '',
      contactPhone: '',
      website: '',
      scoreType: 'PERCENTAGE',
      scoreScale: '',
      courses: [{ name: '' }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'courses' });
  const scoreType = watch('scoreType');

  // A finished account has nothing to do here.
  useEffect(() => {
    if (user && !user.needsSetup) navigate('/institute', { replace: true });
  }, [user, navigate]);

  const save = useMutation({
    mutationFn: (values: SetupValues) =>
      api.post('/institute/setup', {
        fullName: values.fullName,
        username: values.username,
        contactPhone: values.contactPhone ? values.contactPhone : null,
        website: values.website ? values.website : null,
        scoreType: values.scoreType,
        scoreScale: values.scoreType === 'CGPA' ? values.scoreScale : null,
        courses: values.courses.filter((course) => course.name.trim() !== ''),
      }),
    onSuccess: async () => {
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      navigate('/institute', { replace: true });
    },
    onError: (error) => {
      if (!applyFieldErrors(error, setError)) {
        setError('username', { type: 'server', message: errorMessage(error) });
      }
    },
  });

  return (
    <SetupShell
      title={`Set up ${user?.institute?.name ?? 'your institute'}`}
      subtitle="Pick the username you will sign in with, tell us how your institute scores courses, and list the courses your students can choose."
    >
      <form className="space-y-6" onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
        {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" htmlFor="fullName" error={errors.fullName?.message} required>
            <Input id="fullName" autoComplete="name" {...register('fullName')} />
          </Field>
          <Field
            label="Username"
            htmlFor="username"
            error={errors.username?.message}
            hint="Lowercase letters, numbers, dots, underscores or hyphens."
            required
          >
            <Input id="username" autoComplete="username" spellCheck={false} {...register('username')} />
          </Field>
          <Field label="Contact phone" htmlFor="contactPhone" error={errors.contactPhone?.message}>
            <Input id="contactPhone" inputMode="tel" {...register('contactPhone')} />
          </Field>
          <Field label="Website" htmlFor="website" error={errors.website?.message}>
            <Input id="website" type="url" placeholder="https://…" {...register('website')} />
          </Field>
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">How does your institute score courses?</h2>
          <p className="text-[12px] text-muted-foreground">
            Students enter their course score in this system, and recruiters use it for their minimums. It cannot be
            changed later without re-entering every score.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Scoring system" htmlFor="scoreType" error={errors.scoreType?.message} required>
            <Select id="scoreType" {...register('scoreType')}>
              <option value="PERCENTAGE">Percentage</option>
              <option value="CGPA">CGPA</option>
            </Select>
          </Field>
          {scoreType === 'CGPA' ? (
            <Field label="CGPA scale" htmlFor="scoreScale" error={errors.scoreScale?.message} hint="e.g. 10 or 4" required>
              <Input id="scoreScale" type="number" min={1} step="0.1" {...register('scoreScale')} />
            </Field>
          ) : null}
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">Courses</h2>
          <p className="text-[12px] text-muted-foreground">
            The exact names students will see. Add at least one; you can add more later.
          </p>
        </div>

        <div className="space-y-2.5">
          {fields.map((field, index) => (
            <div key={field.id} className="flex items-start gap-2">
              <Field
                label={`Course ${index + 1}`}
                htmlFor={`course-${index}`}
                error={errors.courses?.[index]?.name?.message}
                className="flex-1"
              >
                <Input
                  id={`course-${index}`}
                  placeholder="B.Tech Computer Science"
                  {...register(`courses.${index}.name` as const)}
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="mt-6 text-muted-foreground hover:text-destructive"
                aria-label={`Remove course ${index + 1}`}
                disabled={fields.length === 1}
                onClick={() => remove(index)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}

          <Button type="button" variant="outline" size="sm" onClick={() => append({ name: '' })}>
            <Plus className="h-3.5 w-3.5" />
            Add another course
          </Button>
        </div>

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
