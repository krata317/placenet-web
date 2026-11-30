import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bell, Briefcase, GraduationCap, MapPin, Sparkle, UserRound } from 'lucide-react';
import type { StudentDashboard } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { dashboardQueryKey } from '@/hooks/useStudent';
import { useCurrentUser } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Stat } from '@/components/ui/stat';
import { NotificationItem } from '@/components/student/NotificationItem';
import { cn, scoreText } from '@/lib/utils';

export const StudentDashboardPage = () => {
  const dashboard = useQuery({
    queryKey: dashboardQueryKey,
    queryFn: () => api.get<StudentDashboard>('/student/me/dashboard'),
  });
  const { user } = useCurrentUser();

  if (dashboard.isLoading) return <LoadingState label="Loading your dashboard" />;
  if (dashboard.isError) return <ErrorState message={errorMessage(dashboard.error)} onRetry={() => dashboard.refetch()} />;

  const data = dashboard.data as StudentDashboard;
  const undergrad = data.profile.education.find((item) => item.level === 'UNDERGRAD');
  const class10 = data.profile.education.find((item) => item.level === 'CLASS_10');
  const class12 = data.profile.education.find((item) => item.level === 'CLASS_12');
  const firstName = data.profile.fullName.split(' ')[0];
  const skillCount = data.profile.skills.length;
  const experienceCount = data.profile.experiences.length;

  return (
    <div className="space-y-6">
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
          label="Unread"
          value={data.unreadNotifications}
          hint={data.unreadNotifications === 1 ? 'One notification waiting' : 'Notifications waiting'}
          icon={<Bell className="h-4 w-4" />}
        />
        <Stat
          label="All notifications"
          value={data.totalNotifications}
          hint="Since you joined"
          icon={<GraduationCap className="h-4 w-4" />}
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
                  {undergrad ? `${undergrad.degree}, ${undergrad.branch}` : 'Undergraduate details not added'}
                </p>
                {undergrad ? (
                  <p className="text-muted-foreground">
                    {undergrad.institution ?? 'Institution not set'} ·{' '}
                    {scoreText(undergrad.scoreType, undergrad.scoreValue, undergrad.scoreScale)} ·{' '}
                    {undergrad.passingYear ?? '—'}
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
                <Briefcase className="h-4 w-4" strokeWidth={1.9} />
              </span>
              <div className="text-[13px]">
                <p className="font-medium text-foreground">
                  {skillCount} {skillCount === 1 ? 'skill' : 'skills'} · {experienceCount}{' '}
                  {experienceCount === 1 ? 'experience' : 'experiences'}
                </p>
                <p className="text-muted-foreground">
                  Active backlogs:{' '}
                  {data.profile.activeBacklogs === null ? 'not reported' : data.profile.activeBacklogs}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle>Recent notifications</CardTitle>
            <p className="text-[13px] text-muted-foreground">Shortlists and next steps from your placement cell.</p>
          </div>
          <Link
            to="/student/notifications"
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            See all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent>
          {data.recentNotifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="Nothing here yet"
              description="When your placement cell shortlists you for a role, you'll hear about it here."
            />
          ) : (
            <div className="space-y-3">
              {data.recentNotifications.map((notification) => (
                <NotificationItem key={notification.id} notification={notification} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
