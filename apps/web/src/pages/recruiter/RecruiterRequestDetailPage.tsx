import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageSquare, Pencil } from 'lucide-react';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Alert, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn, formatDate, scoreText, statusLabel, statusTone } from '@/lib/utils';

const Row = ({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) => (
  <div className={cn('flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5', className)}>
    <dt className="shrink-0 text-[13px] text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-right text-[13px] font-medium text-foreground">{value}</dd>
  </div>
);

export const RecruiterRequestDetailPage = () => {
  const { id } = useParams<{ id: string }>();

  const request = useQuery({
    queryKey: ['recruiter', 'request', id],
    queryFn: () => api.get<{ request: HiringRequest }>(`/recruiter/requests/${id}`).then((response) => response.request),
    enabled: Boolean(id),
  });

  if (request.isLoading) return <LoadingState label="Loading request" />;
  if (request.isError) return <ErrorState message={errorMessage(request.error)} onRetry={() => request.refetch()} />;
  if (!request.data) return null;

  const data = request.data;
  const chat = data.channels.find((channel) => channel.kind === 'RECRUITER_INSTITUTE');
  const editable = data.status === 'DRAFT' || data.status === 'CHANGES_REQUESTED';
  const criteria = data.criteria;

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
        title={data.title}
        description={`${data.instituteName ?? 'Institute'} · sent ${formatDate(data.submittedAt ?? data.createdAt)}`}
        actions={<Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>}
      />

      {data.status === 'CHANGES_REQUESTED' && data.reviewNote ? (
        <Alert tone="warning" title="The placement team asked for changes">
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
              <Row label="Location" value={data.location ?? 'Not specified'} />
              <Row
                label="Employment type"
                value={data.employmentType ? data.employmentType.toLowerCase().replace('_', ' ') : 'Not specified'}
              />
              <Row label="Shortlisted" value={String(data.shortlistCount)} />
              <Row
                label="Application link"
                className="sm:col-span-2"
                value={
                  <a
                    href={data.registrationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    title={data.registrationUrl}
                    className="block max-w-full truncate text-primary hover:underline"
                  >
                    {data.registrationUrl.replace(/^https?:\/\//, '')}
                  </a>
                }
              />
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
                <Row label="Class 10" value={criteria.minClass10Percentage === null ? 'Any' : `≥ ${criteria.minClass10Percentage}%`} />
                <Row label="Class 12" value={criteria.minClass12Percentage === null ? 'Any' : `≥ ${criteria.minClass12Percentage}%`} />
                <Row
                  label="Course score"
                  value={
                    criteria.minCourseScore === null
                      ? 'Any'
                      : `≥ ${scoreText(criteria.courseScoreType, criteria.minCourseScore, criteria.courseScoreScale)}`
                  }
                />
                <Row label="Backlogs" value={criteria.maxActiveBacklogs === null ? 'Any' : `≤ ${criteria.maxActiveBacklogs}`} />
                <Row
                  label="Graduation"
                  value={criteria.graduationYears.length === 0 ? 'Any year' : criteria.graduationYears.join(', ')}
                />
                <Row label="Gender" value={criteria.femaleOnly ? 'Female applicants only' : 'Any'} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Skills you asked for</CardTitle>
            </CardHeader>
            <CardContent>
              {data.skills.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">No specific skills.</p>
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
        {chat ? (
          <Link to={`/recruiter/chats/${chat.id}`} className={cn(buttonVariants({ variant: 'outline' }))}>
            <MessageSquare className="h-4 w-4" />
            Chat with institute
          </Link>
        ) : null}
        {editable ? (
          <Link to={`/recruiter/requests/${data.id}/edit`} className={cn(buttonVariants({ variant: 'secondary' }))}>
            <Pencil className="h-4 w-4" />
            {data.status === 'DRAFT' ? 'Continue editing' : 'Edit and resend'}
          </Link>
        ) : null}
      </div>
    </div>
  );
};
