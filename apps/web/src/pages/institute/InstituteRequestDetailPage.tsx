import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ExternalLink, Users, X } from 'lucide-react';
import { DELETED_ACCOUNT_NOTICE } from '@placenet/shared';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { useCourseCatalogue, useSkillCatalogue } from '@/hooks/useStudent';
import { Alert, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Textarea } from '@/components/ui/form';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { CriteriaSummary, RoleMeta } from '@/components/shared/CriteriaSummary';
import { ReviewHistory } from '@/components/shared/ReviewHistory';
import { cn, formatDateTime, statusLabel, statusTone } from '@/lib/utils';

type ReviewAction = 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES';

export const InstituteRequestDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const skills = useSkillCatalogue();
  const courses = useCourseCatalogue();
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [note, setNote] = useState('');

  const request = useQuery({
    queryKey: ['institute', 'request', id],
    queryFn: () => api.get<{ request: HiringRequest }>(`/institute/requests/${id}`).then((response) => response.request),
  });

  const review = useMutation({
    mutationFn: (input: { action: ReviewAction; note: string | null }) =>
      api.post<{ request: HiringRequest }>(`/institute/requests/${id}/review`, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['institute'] });
      setAction(null);
      setNote('');
    },
  });

  if (request.isLoading) return <LoadingState label="Loading request" />;
  if (request.isError) return <ErrorState message={errorMessage(request.error)} onRetry={() => request.refetch()} />;

  const data = request.data as HiringRequest;
  // A request from a deleted recruiter is history: read-only everywhere.
  const canReview = data.status === 'SUBMITTED' && !data.recruiterDeleted;
  const canReject = (data.status === 'SUBMITTED' || data.status === 'CHANGES_REQUESTED') && !data.recruiterDeleted;

  return (
    <div className="space-y-6">
      <Link
        to="/institute/requests"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All requests
      </Link>

      <PageHeader
        title={data.title}
        description={`${data.recruiterDeleted ? DELETED_ACCOUNT_NOTICE.RECRUITER : data.recruiterName} · received ${formatDateTime(data.submittedAt)}`}
        actions={<Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>}
      />

      {data.recruiterDeleted ? (
        <Alert tone="info" title="Kept for your records">
          {DELETED_ACCOUNT_NOTICE.RECRUITER} This request stays visible, but it can no longer be reviewed or shortlisted.
        </Alert>
      ) : null}

      {data.reviewNote ? (
        <Alert
          tone={data.status === 'REJECTED' ? 'error' : data.status === 'APPROVED' ? 'success' : 'warning'}
          title="Note from the last review"
        >
          {data.reviewNote}
        </Alert>
      ) : null}

      {canReview || canReject ? (
        <Card>
          <CardHeader>
            <CardTitle>Your decision</CardTitle>
            <p className="text-[13px] text-muted-foreground">Approving opens every role in this request for shortlisting.</p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              disabled={!canReview}
              onClick={() => {
                setAction('APPROVE');
                setNote('');
              }}
            >
              <Check className="h-4 w-4" />
              Approve
            </Button>
            <Button
              variant="outline"
              disabled={!canReview}
              onClick={() => {
                setAction('REQUEST_CHANGES');
                setNote('');
              }}
            >
              Request changes
            </Button>
            <Button
              variant="outline"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={!canReject}
              onClick={() => {
                setAction('REJECT');
                setNote('');
              }}
            >
              <X className="h-4 w-4" />
              Reject
            </Button>
          </CardContent>
        </Card>
      ) : null}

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
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={statusTone(role.status)}>{statusLabel(role.status)}</Badge>
                  {role.shortlistStatus !== 'NONE' ? (
                    <Badge variant="info">
                      {role.shortlistStatus === 'DISPATCHED' ? 'Dispatched' : 'Draft'} · {role.shortlistedCount}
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
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Application</p>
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
                    <p className="text-[12px] text-muted-foreground">Sent {formatDateTime(role.dispatchedAt)}</p>
                  ) : null}
                  {data.status === 'APPROVED' ? (
                    <div className="pt-2">
                      <Link to={`/institute/roles/${role.id}`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                        <Users className="h-3.5 w-3.5" />
                        View candidates
                      </Link>
                    </div>
                  ) : (
                    // A disabled button rather than a Link with pointer-events
                    // disabled: the link stayed focusable and could still be
                    // opened with the keyboard.
                    <div className="pt-2">
                      <Button variant="outline" size="sm" disabled>
                        <Users className="h-3.5 w-3.5" />
                        View candidates
                      </Button>
                    </div>
                  )}
                  {data.status !== 'APPROVED' ? (
                    <p className="text-[12px] text-muted-foreground">Approve the request to start shortlisting.</p>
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

      <Dialog open={Boolean(action)} onOpenChange={(open) => (open ? undefined : setAction(null))}>
        <DialogContent
          title={action === 'APPROVE' ? 'Approve this request?' : action === 'REJECT' ? 'Reject this request?' : 'Request changes'}
          description={
            action === 'APPROVE'
              ? 'The recruiter will see it as approved and you can begin shortlisting.'
              : 'Your note is shared with the recruiter and kept on record.'
          }
        >
          <div className="space-y-4">
            <Field
              label="Note"
              htmlFor="decisionNote"
              hint={action === 'APPROVE' ? 'Optional' : 'Required'}
              error={review.isError ? errorMessage(review.error) : undefined}
            >
              <Textarea id="decisionNote" rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAction(null)}>
                Cancel
              </Button>
              <Button
                variant={action === 'REJECT' ? 'destructive' : 'default'}
                disabled={review.isPending || (action !== 'APPROVE' && note.trim().length === 0)}
                onClick={() => {
                  if (!action) return;
                  review.mutate({ action, note: note.trim() || null });
                }}
              >
                {review.isPending ? <Spinner /> : null}
                Confirm
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
