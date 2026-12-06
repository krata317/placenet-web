import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { class10Schema, class12Schema, minorSchema, ongoingSchema } from '@placenet/shared';
import type { EducationLevel, EducationRecord, StudentProfile } from '@placenet/shared';
import type { ZodTypeAny } from 'zod';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { api, errorMessage } from '@/lib/api';
import { applyFieldErrors, resolver } from '@/lib/form';
import { profileQueryKey, useCourseCatalogue } from '@/hooks/useStudent';
import { useCurrentUser } from '@/hooks/useAuth';
import { scoreText } from '@/lib/utils';

type EducationFormValues = {
  board: string;
  stream: string;
  courseId: string;
  passingYear: string;
  scoreValue: string;
  activeBacklogs: string;
};

const schemaFor = (level: EducationLevel): ZodTypeAny => {
  if (level === 'CLASS_10') return class10Schema;
  if (level === 'CLASS_12') return class12Schema;
  if (level === 'MINOR') return minorSchema;
  return ongoingSchema;
};

const toValues = (record: EducationRecord | null): EducationFormValues => ({
  board: record?.board ?? '',
  stream: record?.stream ?? '',
  courseId: record?.courseId ?? '',
  passingYear: record?.passingYear === null || record?.passingYear === undefined ? '' : String(record.passingYear),
  scoreValue: record?.scoreValue === null || record?.scoreValue === undefined ? '' : String(record.scoreValue),
  activeBacklogs:
    record?.activeBacklogs === null || record?.activeBacklogs === undefined ? '' : String(record.activeBacklogs),
});

/**
 * One academic record. The score system (percentage or CGPA) is the institute's
 * and is applied by the server, so the label changes but there is no choice to
 * make here.
 */
export const EducationForm = ({ level, record }: { level: EducationLevel; record: EducationRecord | null }) => {
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const isSchool = level === 'CLASS_10' || level === 'CLASS_12';
  const [confirmRemove, setConfirmRemove] = useState(false);
  const courses = useCourseCatalogue();
  const courseList = courses.data ?? [];

  const scoreType = user?.institute?.scoreType ?? 'PERCENTAGE';
  const scoreScale = user?.institute?.scoreScale ?? null;
  const scoreLabel = scoreType === 'CGPA' ? (scoreScale ? `CGPA (out of ${scoreScale})` : 'CGPA') : 'Percentage';

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
    setError,
  } = useForm<EducationFormValues>({
    resolver: resolver<EducationFormValues>(schemaFor(level)),
    defaultValues: toValues(record),
  });

  useEffect(() => {
    reset(toValues(record));
  }, [record, reset]);

  const save = useMutation({
    mutationFn: (values: EducationFormValues) => {
      const payload = isSchool
        ? {
            board: values.board,
            ...(level === 'CLASS_12' ? { stream: values.stream } : {}),
            passingYear: values.passingYear,
            scoreValue: values.scoreValue,
          }
        : {
            courseId: values.courseId,
            passingYear: values.passingYear,
            scoreValue: values.scoreValue,
            activeBacklogs: values.activeBacklogs,
          };
      return api.put<{ profile: StudentProfile }>(`/student/me/education/${level}`, payload);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(profileQueryKey, data.profile);
      queryClient.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (error) => {
      if (!applyFieldErrors(error, setError)) {
        setError('scoreValue', { type: 'server', message: errorMessage(error) });
      }
    },
  });

  const remove = useMutation({
    mutationFn: () => api.delete<{ profile: StudentProfile }>(`/student/me/education/${level}`),
    onSuccess: (data) => {
      queryClient.setQueryData(profileQueryKey, data.profile);
      queryClient.invalidateQueries({ queryKey: ['student'] });
    },
  });

  // The course <select> must not mount before its options exist: the browser
  // resets an unknown value to the first option, and react-hook-form does not
  // re-apply it when the list arrives.
  if (!isSchool && courses.isLoading) {
    return <p className="text-[13px] text-muted-foreground">Loading your institute’s courses…</p>;
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
      {isSchool ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Board" htmlFor={`${level}-board`} error={errors.board?.message} required>
            <Input id={`${level}-board`} placeholder="CBSE, ICSE, State board…" {...register('board')} />
          </Field>
          {level === 'CLASS_12' ? (
            <Field label="Stream" htmlFor={`${level}-stream`} error={errors.stream?.message} required>
              <Input id={`${level}-stream`} placeholder="Science (PCM), Commerce…" {...register('stream')} />
            </Field>
          ) : null}
          <Field label="Passing year" htmlFor={`${level}-year`} error={errors.passingYear?.message} required>
            <Input id={`${level}-year`} type="number" min={1950} {...register('passingYear')} />
          </Field>
          <Field label="Percentage" htmlFor={`${level}-score`} error={errors.scoreValue?.message} hint="0 – 100" required>
            <Input id={`${level}-score`} type="number" step="0.01" min={0} max={100} {...register('scoreValue')} />
          </Field>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={level === 'MINOR' ? 'Minor course' : 'Course'}
              htmlFor={`${level}-course`}
              error={errors.courseId?.message}
              hint="From your institute's catalogue."
              required
            >
              <Select id={`${level}-course`} {...register('courseId')} disabled={courses.isLoading}>
                <option value="" disabled>
                  {courses.isLoading ? 'Loading courses…' : 'Choose your course'}
                </option>
                {courseList.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                    {course.active ? '' : ' (no longer offered)'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Expected passing year" htmlFor={`${level}-year`} error={errors.passingYear?.message} required>
              <Input id={`${level}-year`} type="number" min={1950} {...register('passingYear')} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={scoreLabel} htmlFor={`${level}-score`} error={errors.scoreValue?.message} required>
              <Input
                id={`${level}-score`}
                type="number"
                step="0.01"
                min={0}
                max={scoreType === 'CGPA' ? scoreScale ?? undefined : 100}
                {...register('scoreValue')}
              />
            </Field>
            <Field
              label="Active backlogs"
              htmlFor={`${level}-backlogs`}
              error={errors.activeBacklogs?.message}
              hint="Enter 0 if you have none."
              required
            >
              <Input id={`${level}-backlogs`} type="number" min={0} max={60} {...register('activeBacklogs')} />
            </Field>
          </div>

          {!courses.isLoading && courseList.length === 0 ? (
            <Alert tone="warning" title="Your institute hasn't added any courses yet">
              Ask your placement cell to add the courses it offers. You can save this section once they do.
            </Alert>
          ) : null}
        </div>
      )}

      {record ? (
        <p className="text-[12px] text-muted-foreground">
          On file: {record.courseName ?? record.board ?? '—'} · {scoreText(record.scoreType, record.scoreValue, record.scoreScale)}
          {record.passingYear ? ` · ${record.passingYear}` : ''}
          {record.activeBacklogs !== null ? ` · ${record.activeBacklogs} backlog(s)` : ''}
        </p>
      ) : null}

      {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}
      {save.isSuccess ? <Alert tone="success">Saved.</Alert> : null}
      {remove.isError ? <Alert tone="error">{errorMessage(remove.error)}</Alert> : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {level === 'MINOR' && record ? (
          <Button
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setConfirmRemove(true)}
            disabled={remove.isPending}
          >
            Remove
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={save.isPending || (!isDirty && Boolean(record))}>
          {save.isPending ? <Spinner /> : null}
          {record ? 'Save changes' : 'Save'}
        </Button>
      </div>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title="Remove your minor course?"
        description="This removes the minor course record from your profile. You can add it again later."
        confirmLabel="Remove"
        busy={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSuccess: () => setConfirmRemove(false) })}
      />
    </form>
  );
};
