import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, GraduationCap, MapPin, MessageSquare, Sparkle, UserRound } from 'lucide-react';
import type { StudentDashboard, StudentRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { dashboardQueryKey } from '@/hooks/useStudent';
import { useCurrentUser } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Stat } from '@/components/ui/stat';
import { cn, formatDate, scoreText, statusLabel, statusTone } from '@/lib/utils';

export const StudentDashboardPage = () => {
  const dashboard = useQuery({
    queryKey: dashboardQueryKey,
    queryFn: () => api.get<StudentDashboard>('/student/me/dashboard'),
  });
  const { user } = useCurrentUser();
  const requests = useQuery({
    queryKey: ['student', 'requests', 'ACTIVE'],
    queryFn: () =>
      api.get<{ items: StudentRequest[] }>('/student/me/requests?group=ACTIVE').then((response) => response.items),
  });

  if (dashboard.isLoading) return <LoadingState label="Loading your dashboard" />;
  if (dashboard.isError) return <ErrorState message={errorMessage(dashboard.error)} onRetry={() => dashboard.refetch()} />;

  const data = dashboard.data as StudentDashboard;
  const ongoing = data.profile.education.find((item) => item.level === 'ONGOING');
  const class10 = data.profile.education.find((item) => item.level === 'CLASS_10');
  const class12 = data.profile.education.find((item) => item.level === 'CLASS_12');
  const firstName = data.profile.fullName.split(' ')[0];
  const skillCount = data.profile.skills.length;

  return (
    <div className="space-y-6">
      {data.profile.blacklist ? (
        <Alert tone="warning" title="Shortlisting is paused">
          Your placement cell has paused shortlisting for you until{' '}
          {new Date(data.profile.blacklist.until).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          })}
          . You can still keep your profile up to date.
          {data.profile.blacklist.reason ? (
            <span className="mt-1 block">Note: {data.profile.blacklist.reason}</span>
          ) : null}
        </Alert>
      ) : null}

      <PageHeader
        title={`Good to see you, ${firstName}`}
        description={user?.institute?.name ?? 'Your placement workspace'}
        actions={
          <Link to="/student/profile" className={cn(buttonVariants())}>
            Edit profile
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Profile strength"
          value={`${data.completion.percent}%`}
          hint={`${data.completion.completed} of ${data.completion.total} details in place`}
          icon={<Sparkle className="h-4 w-4" />}
        />
        <Stat
          label="Active requests"
          value={data.activeRequests}
          hint={data.activeRequests === 1 ? 'One placement open' : 'Placements open'}
          icon={<GraduationCap className="h-4 w-4" />}
        />
        <Stat
          label="Unread"
          value={data.unreadAnnouncements}
          hint={data.unreadAnnouncements === 1 ? 'One announcement waiting' : 'Announcements waiting'}
          icon={<MessageSquare className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <CardHeader>
            <CardTitle>Next steps</CardTitle>
            <p className="text-[13px] text-muted-foreground">
              Complete profiles are easier for placement teams to put forward.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-700"
                  style={{ width: `${data.completion.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                <span>{data.completion.percent}% complete</span>
                <span>
                  {data.completion.completed}/{data.completion.total}
                </span>
              </div>
            </div>

            {data.completion.missing.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Still to add</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.completion.missing.map((item) => (
                    <Badge key={item} variant="secondary">
                      {item}
                    </Badge>
                  ))}
                </div>
                <Link
                  to="/student/profile"
                  className="inline-flex items-center gap-1 pt-1 text-[13px] font-medium text-primary hover:underline"
                >
                  Finish your profile
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <p className="text-[13px] font-medium text-success">Everything is filled in. Nicely done.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>At a glance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <UserRound className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 text-[13px]">
                <p className="truncate font-medium text-foreground">{data.profile.fullName}</p>
                <p className="truncate text-muted-foreground">{data.profile.email}</p>
                {data.profile.phone ? <p className="text-muted-foreground">{data.profile.phone}</p> : null}
                <p className="mt-1 flex items-center gap-1 text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {[data.profile.city, data.profile.state].filter(Boolean).join(', ') || 'Location not added yet'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <GraduationCap className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 text-[13px]">
                <p className="font-medium text-foreground">
                  {ongoing ? ongoing.courseName ?? 'Course not set' : 'Course not added yet'}
                </p>
                {ongoing ? (
                  <p className="text-muted-foreground">
                    {scoreText(ongoing.scoreType, ongoing.scoreValue, ongoing.scoreScale)} ·{' '}
                    {ongoing.passingYear ?? '—'}
                    {ongoing.activeBacklogs !== null ? ` · ${ongoing.activeBacklogs} backlog(s)` : ''}
                  </p>
                ) : null}
                <p className="mt-1 text-muted-foreground">
                  Class 10 {class10 ? scoreText(class10.scoreType, class10.scoreValue, class10.scoreScale) : '—'} · Class 12{' '}
                  {class12 ? scoreText(class12.scoreType, class12.scoreValue, class12.scoreScale) : '—'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Sparkle className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="text-[13px]">
                <p className="font-medium text-foreground">
                  {skillCount} {skillCount === 1 ? 'skill' : 'skills'}
                </p>
                <p className="text-muted-foreground">
                  Backlogs:{' '}
                  {ongoing && ongoing.activeBacklogs !== null ? ongoing.activeBacklogs : 'not reported'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Active requests</CardTitle>
            <p className="text-[13px] text-muted-foreground">Requests your placement cell shortlisted you for.</p>
          </div>
          <Link
            to="/student/requests"
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            See all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {(requests.data ?? []).length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="Nothing here yet"
              description="When your placement cell shortlists you for a request, it appears here."
            />
          ) : (
            <div className="space-y-3">
              {(requests.data ?? []).slice(0, 4).map((request) => {
                const chat = request.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');
                return (
                  <div
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-foreground">{request.title}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {request.recruiterName ?? 'Recruiter'} · {formatDate(request.updatedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                      {chat ? (
                        <Link to={`/student/chats/${chat.id}`} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                          Open
                          {chat.unread > 0 ? (
                            <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">
                              {chat.unread}
                            </span>
                          ) : null}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
