import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ListChecks, MessageSquare, Users, X } from 'lucide-react';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/form';
import { cn, formatDate, scoreText, statusLabel, statusTone } from '@/lib/utils';

const CriteriaRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5">
    <dt className="shrink-0 text-[13px] text-muted-foreground">{label}</dt>
    <dd className="min-w-0 break-all text-right text-[13px] font-medium text-foreground">{value}</dd>
  </div>
);

export const InstituteRequestDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');

  const request = useQuery({
    queryKey: ['institute', 'request', id],
    queryFn: () => api.get<{ request: HiringRequest }>(`/institute/requests/${id}`).then((response) => response.request),
    enabled: Boolean(id),
  });

  const review = useMutation({
    mutationFn: (action: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES') =>
      api.post(`/institute/requests/${id}/review`, { action, note: note.trim() === '' ? null : note.trim() }),
    onSuccess: () => {
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['institute'] });
    },
  });

  if (request.isLoading) return <LoadingState label="Loading request" />;
  if (request.isError) return <ErrorState message={errorMessage(request.error)} onRetry={() => request.refetch()} />;
  if (!request.data) return null;

  const data = request.data;
  const recruiterChat = data.channels.find((channel) => channel.kind === 'RECRUITER_INSTITUTE');
  const studentChat = data.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');
  const canDecide = data.status === 'SUBMITTED' || data.status === 'CHANGES_REQUESTED';
  const canApprove = data.status === 'SUBMITTED';
  const criteria = data.criteria;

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
        description={`${data.recruiterName ?? 'Recruiter'} · sent ${formatDate(data.submittedAt ?? data.createdAt)}`}
        actions={<Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>}
      />

      {data.reviewNote ? (
        <Alert tone={data.status === 'CHANGES_REQUESTED' ? 'warning' : 'info'} title="Your last note">
          {data.reviewNote}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>The job</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-foreground">{data.description}</p>
            <dl className="grid gap-x-6 sm:grid-cols-2">
              <CriteriaRow label="Location" value={data.location ?? 'Not specified'} />
              <CriteriaRow
                label="Employment type"
                value={data.employmentType ? data.employmentType.toLowerCase().replace('_', ' ') : 'Not specified'}
              />
              <CriteriaRow label="Application link" value={data.registrationUrl} />
              <CriteriaRow label="Shortlisted" value={String(data.shortlistCount)} />
            </dl>
            {data.assessmentInstructions ? (
              <div className="rounded-lg border border-border bg-secondary p-3">
                <p className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Assessment</p>
                <p className="mt-1 whitespace-pre-wrap text-[13px] text-secondary-foreground">
                  {data.assessmentInstructions}
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Academic criteria</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border">
                <CriteriaRow
                  label="Class 10"
                  value={criteria.minClass10Percentage === null ? 'Any' : `≥ ${criteria.minClass10Percentage}%`}
                />
                <CriteriaRow
                  label="Class 12"
                  value={criteria.minClass12Percentage === null ? 'Any' : `≥ ${criteria.minClass12Percentage}%`}
                />
                <CriteriaRow
                  label="Course score"
                  value={
                    criteria.minCourseScore === null
                      ? 'Any'
                      : `≥ ${scoreText(criteria.courseScoreType, criteria.minCourseScore, criteria.courseScoreScale)}`
                  }
                />
                <CriteriaRow
                  label="Backlogs"
                  value={criteria.maxActiveBacklogs === null ? 'Any' : `≤ ${criteria.maxActiveBacklogs}`}
                />
                <CriteriaRow
                  label="Graduation"
                  value={criteria.graduationYears.length === 0 ? 'Any year' : criteria.graduationYears.join(', ')}
                />
                <CriteriaRow
                  label="Courses"
                  value={criteria.allowedCourseIds.length === 0 ? 'Any course' : `${criteria.allowedCourseIds.length} selected`}
                />
                <CriteriaRow label="Gender" value={criteria.femaleOnly ? 'Female applicants only' : 'Any'} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Skills requested</CardTitle>
            </CardHeader>
            <CardContent>
              {data.skills.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">No specific skills. Shortlisting is academic only.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.skills.map((skill) => (
                    <span
                      key={skill.id}
                      className="rounded-full border border-border bg-secondary px-2.5 py-1 text-[12px] text-secondary-foreground"
                    >
                      {skill.name}
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {recruiterChat ? (
          <Link to={`/institute/chats/${recruiterChat.id}`} className={cn(buttonVariants({ variant: 'outline' }))}>
            <MessageSquare className="h-4 w-4" />
            Recruiter chat
          </Link>
        ) : null}
        {studentChat ? (
          <Link to={`/institute/chats/${studentChat.id}`} className={cn(buttonVariants({ variant: 'outline' }))}>
            <Users className="h-4 w-4" />
            Student chat
          </Link>
        ) : null}
        {data.status === 'APPROVED' ? (
          <Link to={`/institute/requests/${data.id}/shortlist`} className={cn(buttonVariants({ variant: 'secondary' }))}>
            <ListChecks className="h-4 w-4" />
            {data.shortlistCount > 0 ? 'View shortlist' : 'Build shortlist'}
          </Link>
        ) : null}
      </div>

      {canDecide ? (
        <Card>
          <CardHeader>
            <CardTitle>Decision</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={3}
              value={note}
              maxLength={1000}
              placeholder="Optional for approval. Required when rejecting or asking for changes."
              onChange={(event) => setNote(event.target.value)}
            />
            {review.isError ? <Alert tone="error">{errorMessage(review.error)}</Alert> : null}
            <div className="flex flex-wrap gap-2">
              {canApprove ? (
                <Button onClick={() => review.mutate('APPROVE')} disabled={review.isPending}>
                  {review.isPending ? <Spinner /> : <Check className="h-4 w-4" />}
                  Approve
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => review.mutate('REQUEST_CHANGES')} disabled={review.isPending}>
                Request changes
              </Button>
              <Button variant="destructive" onClick={() => review.mutate('REJECT')} disabled={review.isPending}>
                <X className="h-4 w-4" />
                Reject
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
};
