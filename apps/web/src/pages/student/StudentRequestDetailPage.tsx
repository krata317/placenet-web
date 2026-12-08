import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, ExternalLink, MapPin, MessageSquare, X } from 'lucide-react';
import type { StudentRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/feedback';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

const employmentLabel: Record<string, string> = {
  FULL_TIME: 'Full time',
  INTERNSHIP: 'Internship',
  PART_TIME: 'Part time',
  CONTRACT: 'Contract',
};

/**
 * What a shortlisted student needs to act on: the job description, the
 * recruiter's assessment notes and the application link, plus the way into the
 * placement cell's announcements.
 */
export const StudentRequestDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const request = useQuery({
    queryKey: ['student', 'request', id],
    queryFn: () =>
      api.get<{ request: StudentRequest }>(`/student/me/requests/${id}`).then((response) => response.request),
  });

  if (request.isLoading) return <LoadingState label="Loading request" />;
  if (request.isError) return <ErrorState message={errorMessage(request.error)} onRetry={() => request.refetch()} />;

  const data = request.data as StudentRequest;
  const chat = data.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');

  return (
    <div className="space-y-6">
      <Link
        to="/student/requests"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All requests
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">{data.title}</h1>
          <p className="text-[13px] text-muted-foreground">
            {data.recruiterName ?? 'Recruiter'}
            {data.location ? ` · ${data.location}` : ''}
            {data.employmentType ? ` · ${employmentLabel[data.employmentType] ?? data.employmentType}` : ''}
          </p>
        </div>
        <Badge variant={statusTone(data.status)}>{statusLabel(data.status)}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {data.registrationUrl ? (
          <a
            href={data.registrationUrl}
            target="_blank"
            rel="noreferrer noopener"
            className={cn(buttonVariants({ size: 'sm' }))}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Apply on the recruiter's site
          </a>
        ) : null}
        {chat ? (
          <Link to={`/student/chats/${chat.id}`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
            <MessageSquare className="h-3.5 w-3.5" />
            Announcements
            {chat.unread > 0 ? (
              <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
                {chat.unread}
              </span>
            ) : null}
          </Link>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>About the role</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground">{data.description}</p>
          {data.location ? (
            <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" />
              {data.location}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {data.assessmentInstructions ? (
        <Card>
          <CardHeader>
            <CardTitle>Assessment details</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-foreground">
              {data.assessmentInstructions}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {data.skillMatch.total > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Skills the recruiter asked for</CardTitle>
            <p className="text-[13px] text-muted-foreground">
              {data.skillMatch.matched} of {data.skillMatch.total} are on your profile. These never affect your
              eligibility — the shortlist is academic.
            </p>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5">
              {data.skillMatch.skills.map((skill) => (
                <span
                  key={skill.id}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px]',
                    skill.matched
                      ? 'border-success/30 bg-success/10 text-success'
                      : 'border-border bg-muted text-muted-foreground',
                  )}
                >
                  {skill.matched ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                  {skill.name}
                </span>
              ))}
            </div>
            {data.skillMatch.matched < data.skillMatch.total ? (
              <p className="mt-3 text-[12px] text-muted-foreground">
                Missing skills can be added from the catalogue on your{' '}
                <Link to="/student/profile" className="font-medium text-primary hover:underline">
                  profile
                </Link>
                .
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        Sent {formatDate(data.createdAt)}
        <ArrowRight className="h-3 w-3" />
        updated {formatDate(data.updatedAt)}
      </p>
    </div>
  );
};
