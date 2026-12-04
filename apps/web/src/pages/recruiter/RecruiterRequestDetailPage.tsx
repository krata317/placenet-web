import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, Pencil, Send, Trash2 } from 'lucide-react';
import { DELETED_ACCOUNT_NOTICE } from '@placenet/shared';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { useInstituteCourseCatalogue, useInstituteSkillCatalogue } from '@/hooks/useStudent';
import { Alert, ErrorState, LoadingState, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CriteriaSummary, RoleMeta } from '@/components/shared/CriteriaSummary';
import { ReviewHistory } from '@/components/shared/ReviewHistory';
import { cn, formatDateTime, statusLabel, statusTone } from '@/lib/utils';

export const RecruiterRequestDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const request = useQuery({
    queryKey: ['recruiter', 'request', id],
    queryFn: () => api.get<{ request: HiringRequest }>(`/recruiter/requests/${id}`).then((response) => response.request),
  });

  // A recruiter belongs to no institute, so skill and course names come from
  // the institute this request was addressed to.
  const skills = useInstituteSkillCatalogue(request.data?.instituteId);
  const courses = useInstituteCourseCatalogue(request.data?.instituteId);

  const submit = useMutation({
    mutationFn: () => api.post<{ request: HiringRequest }>(`/recruiter/requests/${id}/submit`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recruiter'] });
    },
  });

  const remove = useMutation({
    mutationFn: () => api.delete<void>(`/recruiter/requests/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recruiter'] });
      navigate('/recruiter/requests', { replace: true });
    },
  });

  if (request.isLoading) return <LoadingState label="Loading request" />;
  if (request.isError) return <ErrorState message={errorMessage(request.error)} onRetry={() => request.refetch()} />;

  const data = request.data as HiringRequest;
  // A request addressed to a deleted institute is history: it can be read but not changed.
  const editable = !data.instituteDeleted && (data.status === 'DRAFT' || data.status === 'CHANGES_REQUESTED');

  return (
    <div className="space-y-6">
      <Link
        to="/recruiter/requests"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All requests
      </Link>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] sm:text-[26px]">{data.title}</h1>
            <Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>
          </div>
          <p className="text-[13px] text-muted-foreground">
            {data.instituteName} · created {formatDateTime(data.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <>
              <Link to={`/recruiter/requests/${data.id}/edit`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Link>
              <Button size="sm" onClick={() => submit.mutate()} disabled={submit.isPending}>
                {submit.isPending ? <Spinner /> : <Send className="h-3.5 w-3.5" />}
                Submit for review
              </Button>
            </>
          ) : null}
          {data.status === 'DRAFT' ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={remove.isPending}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-[12px] text-muted-foreground">
        Sent {formatDateTime(data.submittedAt)} · Reviewed {formatDateTime(data.reviewedAt)}
      </p>

      {data.instituteDeleted ? (
        <Alert tone="info" title="Kept for your records">
          {DELETED_ACCOUNT_NOTICE.INSTITUTE} This request can no longer be edited or submitted.
        </Alert>
      ) : null}

      {data.reviewNote ? (
        <Alert
          tone={data.status === 'REJECTED' ? 'error' : data.status === 'APPROVED' ? 'success' : 'warning'}
          title={data.status === 'REJECTED' ? 'Why it was rejected' : 'Note from the placement team'}
        >
          {data.reviewNote}
        </Alert>
      ) : null}

      {submit.isError ? <Alert tone="error">{errorMessage(submit.error)}</Alert> : null}
      {remove.isError ? <Alert tone="error">{errorMessage(remove.error)}</Alert> : null}

      {data.assessmentInstructions ? (
        <Card>
          <CardHeader>
            <CardTitle>Assessment</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground">{data.assessmentInstructions}</p>
          </CardContent>
        </Card>
      ) : null}

      <div className="space-y-4">
        {data.roles.map((role, index) => (
          <Card key={role.id}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-baseline gap-2">
                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">0{index + 1}</span>
                  {role.title}
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant={statusTone(role.status)}>{statusLabel(role.status)}</Badge>
                  {role.shortlistStatus !== 'NONE' ? (
                    <Badge variant="info">
                      {role.shortlistStatus === 'DISPATCHED' ? 'Shortlist sent' : 'Shortlist draft'} · {role.shortlistedCount}
                    </Badge>
                  ) : null}
                </div>
              </div>
              <RoleMeta location={role.location} employmentType={role.employmentType} />
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="whitespace-pre-line text-[13px] leading-relaxed text-muted-foreground">{role.description}</p>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Eligibility</p>
                  <CriteriaSummary criteria={role.criteria} skills={skills.data ?? []} courses={courses.data ?? []} />
                </div>
                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Application link</p>
                  <a
                    href={role.registrationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-start gap-1.5 break-all text-[13px] font-medium text-foreground hover:text-primary"
                  >
                    {role.registrationUrl}
                    <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                  </a>
                  {role.dispatchedAt ? (
                    <p className="mt-2 text-[12px] text-muted-foreground">Sent {formatDateTime(role.dispatchedAt)}</p>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>History</CardTitle>
        </CardHeader>
        <CardContent>
          <ReviewHistory events={data.reviewEvents ?? []} />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this draft?"
        description="The request and all of its roles will be removed. This cannot be undone."
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
};
