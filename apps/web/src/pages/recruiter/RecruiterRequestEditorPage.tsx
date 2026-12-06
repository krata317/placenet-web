import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import type { HiringRequest, InstituteSummary } from '@placenet/shared';
import { Alert, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { RoleFields } from '@/components/recruiter/RoleFields';
import { useInstituteCourseCatalogue, useInstituteSkillCatalogue } from '@/hooks/useStudent';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { emptyRequest, emptyRole, requestToValues, valuesToPayload, type RequestFormValues } from './requestForm';

export const RecruiterRequestEditorPage = () => {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [instituteId, setInstituteId] = useState('');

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

  // The skill and course catalogues belong to the institute the request is addressed to.
  const skills = useInstituteSkillCatalogue(instituteId || undefined);
  const courses = useInstituteCourseCatalogue(instituteId || undefined);

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<RequestFormValues>({ defaultValues: emptyRequest() });

  const { fields, append, remove } = useFieldArray({ control, name: 'roles' });

  useEffect(() => {
    if (existing.data) {
      reset(requestToValues(existing.data));
      setInstituteId(existing.data.instituteId);
    }
  }, [existing.data, reset]);

  const save = useMutation({
    mutationFn: (input: { values: RequestFormValues; submit: boolean }) => {
      const payload = { ...valuesToPayload(input.values), submit: input.submit };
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
        description="Add the roles you're hiring for. Each one gets its own criteria and shortlist."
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
                  defaultValue=""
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

            <Field label="Request title" htmlFor="title" error={errors.title?.message} hint="For your own reference." required>
              <Input id="title" placeholder="Graduate hiring drive — August" {...register('title', { required: 'Give this request a title' })} />
            </Field>

            <Field
              label="Assessment or next steps"
              htmlFor="assessmentInstructions"
              error={errors.assessmentInstructions?.message}
              hint="Shared with shortlisted students."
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

        <div className="space-y-4">
          {fields.map((field, index) => (
            <RoleFields
              key={field.id}
              index={index}
              register={register}
              errors={errors}
              watch={watch}
              setValue={setValue}
              skills={skills.data ?? []}
              courses={courses.data ?? []}
              scoreSystem={
                selectedInstitute
                  ? { scoreType: selectedInstitute.scoreType, scoreScale: selectedInstitute.scoreScale }
                  : null
              }
              canRemove={fields.length > 1}
              instituteSelected={canEdit}
              onRemove={() => remove(index)}
            />
          ))}
        </div>

        {!canEdit ? <Alert tone="info">Choose an institute to continue.</Alert> : null}

        {save.isError ? <Alert tone="error">{errorMessage(save.error)}</Alert> : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" onClick={() => append(emptyRole())} disabled={!canEdit}>
            <Plus className="h-3.5 w-3.5" />
            Add another role
          </Button>
          <div className="flex gap-2">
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
              Submit for review
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
