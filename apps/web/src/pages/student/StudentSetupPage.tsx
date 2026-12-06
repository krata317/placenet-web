import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import type { Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { studentSetupSchema } from '@placenet/shared';
import type { StudentProfile } from '@placenet/shared';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { SetupShell } from '@/components/shared/SetupShell';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors } from '@/lib/form';
import { useCourseCatalogue } from '@/hooks/useStudent';
import { useCurrentUser } from '@/hooks/useAuth';

type ScoreFields = { scoreValue: string; passingYear: string; activeBacklogs: string };

type SetupValues = {
  gender: 'MALE' | 'FEMALE' | '';
  resumeUrl: string;
  courseId: string;
  minorCourseId: string;
  class10: { board: string; passingYear: string; scoreValue: string };
  class12: { board: string; stream: string; passingYear: string; scoreValue: string };
  course: ScoreFields;
  minor: ScoreFields;
};

const emptyScore: ScoreFields = { scoreValue: '', passingYear: '', activeBacklogs: '' };

/**
 * The minor fields stay mounted but are only meaningful when a minor course is
 * chosen, so they are dropped before validation instead of blocking a form
 * whose minor section is hidden.
 */
const setupResolver: Resolver<SetupValues> = (values, context, options) =>
  (zodResolver(studentSetupSchema) as unknown as Resolver<SetupValues>)(
    { ...values, minor: values.minorCourseId ? values.minor : null } as unknown as SetupValues,
    context,
    options,
  );

/**
 * The student's first sign-in: the identity details, the course (and optional
 * minor) and the full academic record. It is the only place these are asked
 * together, and the app does not open until it is done.
 */
export const StudentSetupPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refetch } = useCurrentUser();
  const courses = useCourseCatalogue();
  const courseList = courses.data ?? [];

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<SetupValues>({
    resolver: setupResolver,
    defaultValues: {
      gender: '',
      resumeUrl: '',
      courseId: '',
      minorCourseId: '',
      class10: { board: '', passingYear: '', scoreValue: '' },
      class12: { board: '', stream: '', passingYear: '', scoreValue: '' },
      course: { ...emptyScore },
      minor: { ...emptyScore },
    },
  });

  const minorCourseId = watch('minorCourseId');
  const scoreType = user?.institute?.scoreType ?? 'PERCENTAGE';
  const scoreScale = user?.institute?.scoreScale ?? null;
  const scoreLabel = scoreType === 'CGPA' ? (scoreScale ? `CGPA (out of ${scoreScale})` : 'CGPA') : 'Percentage';

  useEffect(() => {
    if (user && !user.needsSetup) navigate('/student', { replace: true });
  }, [user, navigate]);

  const save = useMutation({
    mutationFn: (values: SetupValues) =>
      api.post<{ profile: StudentProfile }>('/student/me/setup', {
        gender: values.gender,
        resumeUrl: values.resumeUrl,
        courseId: values.courseId,
        minorCourseId: values.minorCourseId ? values.minorCourseId : null,
        class10: values.class10,
        class12: values.class12,
        course: values.course,
        minor: values.minorCourseId ? values.minor : null,
      }),
    onSuccess: async () => {
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['student'] });
      navigate('/student', { replace: true });
    },
    onError: (error) => {
      if (!applyFieldErrors(error, setError)) {
        setError('resumeUrl', { type: 'server', message: errorMessage(error) });
      }
    },
  });

  return (
    <SetupShell
      title="Finish your profile"
      subtitle="Your placement team approved your account. Add your course and academic record so recruiters can check eligibility."
    >
      <form className="space-y-6" onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
        {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

        {!courses.isLoading && courseList.length === 0 ? (
          <Alert tone="warning" title="Your institute hasn't added any courses yet">
            Ask your placement cell to finish setting up its course catalogue. You can complete this page once it does.
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Gender" htmlFor="gender" error={errors.gender?.message} required>
            <Select id="gender" {...register('gender')}>
              <option value="" disabled>
                Select your gender
              </option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </Field>
          <Field
            label="Resume link"
            htmlFor="resumeUrl"
            error={errors.resumeUrl?.message}
            hint="A link anyone can open, with no sign-in."
            required
          >
            <Input id="resumeUrl" type="url" placeholder="https://drive.google.com/…" {...register('resumeUrl')} />
          </Field>
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">Your course</h2>
          <p className="text-[12px] text-muted-foreground">Pick the course you are studying now, and a minor if you have one.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Course" htmlFor="courseId" error={errors.courseId?.message} required>
            <Select id="courseId" {...register('courseId')} disabled={courses.isLoading}>
              <option value="" disabled>
                {courses.isLoading ? 'Loading courses…' : 'Choose your course'}
              </option>
              {courseList.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Minor course"
            htmlFor="minorCourseId"
            error={errors.minorCourseId?.message}
            hint="Optional. It must be different from your main course."
          >
            <Select id="minorCourseId" {...register('minorCourseId')}>
              <option value="">No minor course</option>
              {courseList.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">Class 10</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Board" htmlFor="class10-board" error={errors.class10?.board?.message} required>
            <Input id="class10-board" placeholder="CBSE, ICSE, State board…" {...register('class10.board')} />
          </Field>
          <Field label="Passing year" htmlFor="class10-year" error={errors.class10?.passingYear?.message} required>
            <Input id="class10-year" type="number" min={1950} {...register('class10.passingYear')} />
          </Field>
          <Field label="Percentage" htmlFor="class10-score" error={errors.class10?.scoreValue?.message} required>
            <Input id="class10-score" type="number" step="0.01" min={0} max={100} {...register('class10.scoreValue')} />
          </Field>
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">Class 12</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Board" htmlFor="class12-board" error={errors.class12?.board?.message} required>
            <Input id="class12-board" {...register('class12.board')} />
          </Field>
          <Field label="Stream" htmlFor="class12-stream" error={errors.class12?.stream?.message} required>
            <Input id="class12-stream" placeholder="Science (PCM)" {...register('class12.stream')} />
          </Field>
          <Field label="Passing year" htmlFor="class12-year" error={errors.class12?.passingYear?.message} required>
            <Input id="class12-year" type="number" min={1950} {...register('class12.passingYear')} />
          </Field>
          <Field label="Percentage" htmlFor="class12-score" error={errors.class12?.scoreValue?.message} required>
            <Input id="class12-score" type="number" step="0.01" min={0} max={100} {...register('class12.scoreValue')} />
          </Field>
        </div>

        <div className="border-t border-border/70 pt-5">
          <h2 className="text-[13px] font-semibold text-foreground">Course record</h2>
          <p className="text-[12px] text-muted-foreground">
            Your institute records scores as {scoreType === 'CGPA' ? `a CGPA${scoreScale ? ` out of ${scoreScale}` : ''}` : 'a percentage'}.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={scoreLabel} htmlFor="course-score" error={errors.course?.scoreValue?.message} required>
            <Input
              id="course-score"
              type="number"
              step="0.01"
              min={0}
              max={scoreType === 'CGPA' ? scoreScale ?? undefined : 100}
              {...register('course.scoreValue')}
            />
          </Field>
          <Field
            label="Expected passing year"
            htmlFor="course-year"
            error={errors.course?.passingYear?.message}
            required
          >
            <Input id="course-year" type="number" min={1950} {...register('course.passingYear')} />
          </Field>
          <Field
            label="Active backlogs"
            htmlFor="course-backlogs"
            error={errors.course?.activeBacklogs?.message}
            hint="Enter 0 if you have none."
            required
          >
            <Input id="course-backlogs" type="number" min={0} max={60} {...register('course.activeBacklogs')} />
          </Field>
        </div>

        {minorCourseId ? (
          <>
            <div className="border-t border-border/70 pt-5">
              <h2 className="text-[13px] font-semibold text-foreground">Minor course record</h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={scoreLabel} htmlFor="minor-score" error={errors.minor?.scoreValue?.message} required>
                <Input
                  id="minor-score"
                  type="number"
                  step="0.01"
                  min={0}
                  max={scoreType === 'CGPA' ? scoreScale ?? undefined : 100}
                  {...register('minor.scoreValue')}
                />
              </Field>
              <Field
                label="Expected passing year"
                htmlFor="minor-year"
                error={errors.minor?.passingYear?.message}
                required
              >
                <Input id="minor-year" type="number" min={1950} {...register('minor.passingYear')} />
              </Field>
              <Field
                label="Active backlogs"
                htmlFor="minor-backlogs"
                error={errors.minor?.activeBacklogs?.message}
                required
              >
                <Input id="minor-backlogs" type="number" min={0} max={60} {...register('minor.activeBacklogs')} />
              </Field>
            </div>
          </>
        ) : null}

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
