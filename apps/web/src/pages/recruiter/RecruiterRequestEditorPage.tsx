import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import type { HiringRequest, InstituteSummary } from '@placenet/shared';
import { Alert, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { SkillPicker } from '@/components/shared/SkillPicker';
import { useInstituteCourseCatalogue } from '@/hooks/useStudent';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { emptyRequest, requestToValues, valuesToPayload, type RequestFormValues } from './requestForm';

export const RecruiterRequestEditorPage = () => {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [instituteId, setInstituteId] = useState('');
  const [skills, setSkills] = useState<string[]>([]);

  const institutes = useQuery({
    queryKey: ['institutes', 'public'],
    queryFn: () => api.get<{ items: InstituteSummary[] }>('/institutes').then((response) => response.items),
    staleTime: 60_000,
  });

  const existing = useQuery({
    queryKey: ['recruiter', 'request', id],
    queryFn: () => api.get<{ request: HiringRequest }>(`/recruiter/requests/${id}`).then((response) => response.request),
    enabled: isEdit,
  });

  const courses = useInstituteCourseCatalogue(instituteId || undefined);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RequestFormValues>({ defaultValues: emptyRequest() });

  useEffect(() => {
    if (existing.data) {
      reset(requestToValues(existing.data));
      setInstituteId(existing.data.instituteId);
      setSkills(existing.data.skills.map((skill) => skill.id));
    }
  }, [existing.data, reset]);

  const save = useMutation({
    mutationFn: (input: { values: RequestFormValues; submit: boolean }) => {
      const payload = { ...valuesToPayload(input.values), skillIds: skills, submit: input.submit };
      return isEdit
        ? api.put<{ request: HiringRequest }>(`/recruiter/requests/${id}`, payload)
        : api.post<{ request: HiringRequest }>('/recruiter/requests', { ...payload, instituteId });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['recruiter'] });
      navigate(`/recruiter/requests/${data.request.id}`);
    },
  });

  if (isEdit && existing.isLoading) return <LoadingState label="Loading request" />;
  if (isEdit && existing.isError) return <ErrorState message={errorMessage(existing.error)} onRetry={() => existing.refetch()} />;

  if (isEdit && existing.data && existing.data.status !== 'DRAFT' && existing.data.status !== 'CHANGES_REQUESTED') {
    return (
      <div className="space-y-4">
        <PageHeader title="This request can't be edited" />
        <Alert tone="warning">Only drafts and requests sent back for changes can be edited.</Alert>
        <Link to={`/recruiter/requests/${id}`} className={cn(buttonVariants({ variant: 'outline' }))}>
          Back to request
        </Link>
      </div>
    );
  }

  const instituteList = institutes.data ?? [];
  const canEdit = Boolean(instituteId);
  const selectedInstitute = instituteList.find((institute) => institute.id === instituteId) ?? null;
  const courseList = courses.data ?? [];

  return (
    <div className="space-y-6">
      <Link
        to="/recruiter/requests"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All requests
      </Link>

      <PageHeader
        title={isEdit ? 'Edit request' : 'New request'}
        description="One request is one job: a title, an academic bar and the skills you are looking for."
      />

      {existing.data?.status === 'CHANGES_REQUESTED' && existing.data.reviewNote ? (
        <Alert tone="warning" title="The placement team asked for changes">
          {existing.data.reviewNote}
        </Alert>
      ) : null}

      <form className="space-y-4" noValidate onSubmit={(event) => event.preventDefault()}>
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <Field
              label="Institute"
              htmlFor="instituteId"
              hint={isEdit ? 'Set when the request was created.' : 'This request goes to one institute.'}
              required
            >
              {isEdit ? (
                <Input id="instituteId" value={existing.data?.instituteName ?? ''} readOnly disabled />
              ) : institutes.isLoading ? (
                <div className="flex h-10 items-center gap-2 rounded-lg border border-input bg-card px-3.5 text-sm text-muted-foreground">
                  <Spinner /> Loading institutes
                </div>
              ) : instituteList.length === 0 ? (
                <Alert tone="warning" title="No institute has joined yet">
                  An institute needs to register before it can receive requests.
                </Alert>
              ) : (
                <Select
                  id="instituteId"
                  required
                  value={instituteId}
                  onChange={(event) => setInstituteId(event.target.value)}
                >
                  <option value="" disabled>
                    Choose an institute
                  </option>
                  {instituteList.map((institute) => (
                    <option key={institute.id} value={institute.id}>
                      {institute.name} · {institute.state}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label="Job title" htmlFor="title" error={errors.title?.message} hint="Shown to the institute and to shortlisted students." required>
              <Input id="title" placeholder="Software Engineer — 2027" {...register('title', { required: 'Give this request a title' })} />
            </Field>

            <Field label="Job description" htmlFor="description" error={errors.description?.message} required>
              <Textarea
                id="description"
                rows={4}
                placeholder="What the role involves, who it suits, and what the student will work on."
                {...register('description', { required: 'Describe the job' })}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Location" htmlFor="location" error={errors.location?.message}>
                <Input id="location" placeholder="Bengaluru" {...register('location')} />
              </Field>
              <Field label="Employment type" htmlFor="employmentType" error={errors.employmentType?.message}>
                <Select id="employmentType" {...register('employmentType')}>
                  <option value="">Not specified</option>
                  <option value="FULL_TIME">Full time</option>
                  <option value="INTERNSHIP">Internship</option>
                  <option value="PART_TIME">Part time</option>
                  <option value="CONTRACT">Contract</option>
                </Select>
              </Field>
            </div>

            <Field
              label="Application link"
              htmlFor="registrationUrl"
              error={errors.registrationUrl?.message}
              hint="Where shortlisted students complete your own application."
              required
            >
              <Input id="registrationUrl" placeholder="https://careers.example.com/apply" {...register('registrationUrl', { required: 'Add the application link' })} />
            </Field>

            <Field
              label="Assessment or next steps"
              htmlFor="assessmentInstructions"
              error={errors.assessmentInstructions?.message}
              hint="Shared with shortlisted students and their placement cell."
            >
              <Textarea
                id="assessmentInstructions"
                rows={3}
                placeholder="Test format, interview rounds, documents to carry…"
                {...register('assessmentInstructions')}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Academic criteria</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="text-[13px] text-muted-foreground">
              Only these academic rules decide who appears on the shortlist. Leave a field empty to ignore it.
            </p>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Minimum Class 10 %" htmlFor="minClass10Percentage" error={errors.minClass10Percentage?.message}>
                <Input id="minClass10Percentage" inputMode="decimal" placeholder="e.g. 60" {...register('minClass10Percentage')} />
              </Field>
              <Field label="Minimum Class 12 %" htmlFor="minClass12Percentage" error={errors.minClass12Percentage?.message}>
                <Input id="minClass12Percentage" inputMode="decimal" placeholder="e.g. 60" {...register('minClass12Percentage')} />
              </Field>
              <Field
                label="Minimum course score"
                htmlFor="minCourseScore"
                error={errors.minCourseScore?.message}
                hint={
                  selectedInstitute
                    ? selectedInstitute.scoreType === 'CGPA'
                      ? `CGPA out of ${selectedInstitute.scoreScale ?? '—'}`
                      : 'Percentage'
                    : undefined
                }
              >
                <Input id="minCourseScore" inputMode="decimal" placeholder="e.g. 7.0" {...register('minCourseScore')} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Maximum active backlogs" htmlFor="maxActiveBacklogs" error={errors.maxActiveBacklogs?.message}>
                <Input id="maxActiveBacklogs" inputMode="numeric" placeholder="e.g. 0" {...register('maxActiveBacklogs')} />
              </Field>
              <Field
                label="Graduation years"
                htmlFor="graduationYears"
                error={errors.graduationYears?.message}
                hint="Comma separated, e.g. 2026, 2027. Empty means any year."
              >
                <Input id="graduationYears" placeholder="e.g. 2026, 2027" {...register('graduationYears')} />
              </Field>
            </div>

            <Field label="Courses" htmlFor="courseIds" hint="Empty means any course.">
              {!canEdit ? (
                <p className="text-[13px] text-muted-foreground">Choose an institute to see its courses.</p>
              ) : courses.isLoading ? (
                <div className="flex h-10 items-center gap-2 text-[13px] text-muted-foreground">
                  <Spinner /> Loading courses
                </div>
              ) : courseList.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">This institute has not added any courses yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2" id="courseIds">
                  {courseList.map((course) => (
                    <label
                      key={course.id}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-[12.5px] text-foreground"
                    >
                      <input type="checkbox" value={course.id} className="h-3.5 w-3.5" {...register('allowedCourseIds')} />
                      {course.name}
                    </label>
                  ))}
                </div>
              )}
            </Field>

            <label className="flex items-start gap-2.5 rounded-lg border border-border bg-card p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4" {...register('femaleOnly')} />
              <span>
                <span className="block text-[13px] font-medium text-foreground">Female applicants only</span>
                <span className="block text-[12px] text-muted-foreground">
                  Adds a gender check to the shortlist. It is applied alongside the academic rules.
                </span>
              </span>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills you are looking for</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[13px] text-muted-foreground">
              Skills never filter the shortlist. They tell a shortlisted student how well they match the job.
            </p>
            <SkillPicker value={skills} onChange={setSkills} id="skillIds" />
          </CardContent>
        </Card>

        {!canEdit ? <Alert tone="info">Choose an institute to continue.</Alert> : null}

        {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="outline"
            disabled={save.isPending || !canEdit}
            onClick={handleSubmit((values) => save.mutate({ values, submit: false }))}
          >
            {save.isPending ? <Spinner /> : null}
            Save as draft
          </Button>
          <Button
            disabled={save.isPending || !canEdit}
            onClick={handleSubmit((values) => save.mutate({ values, submit: true }))}
          >
            {save.isPending ? <Spinner /> : null}
            {isEdit ? 'Save and send' : 'Send to institute'}
          </Button>
        </div>
      </form>
    </div>
  );
};
