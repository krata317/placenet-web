import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bell, Check, ClipboardCheck, GraduationCap, Send, UserPlus, Wrench } from 'lucide-react';
import type { InstituteStats } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { useCurrentUser } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { cn } from '@/lib/utils';

const statCards = [
  { key: 'students', label: 'Students', icon: GraduationCap, to: '/institute/students' },
  { key: 'pendingOnboarding', label: 'Join requests', icon: UserPlus, to: '/institute/onboarding' },
  { key: 'requestsAwaitingReview', label: 'Awaiting review', icon: ClipboardCheck, to: '/institute/requests' },
  { key: 'approvedRequests', label: 'Approved', icon: Send, to: '/institute/requests' },
  { key: 'notificationsSent', label: 'Students notified', icon: Bell, to: '/institute/dispatches' },
] as const;

export const InstituteDashboardPage = () => {
  const stats = useQuery({ queryKey: ['institute', 'stats'], queryFn: () => api.get<InstituteStats>('/institute/stats') });
  const { user } = useCurrentUser();

  if (stats.isLoading) return <LoadingState label="Loading your workspace" />;
  if (stats.isError) return <ErrorState message={errorMessage(stats.error)} onRetry={() => stats.refetch()} />;

  const data = stats.data as InstituteStats;

  const setupSteps = [
    {
      title: 'Add your courses',
      body: 'Students pick one course from this list, and recruiters filter by it.',
      done: data.courses > 0,
      to: '/institute/courses',
      cta: 'Manage courses',
    },
    {
      title: 'Add your skills',
      body: 'Create the list students pick from and recruiters search against.',
      done: data.skills > 0,
      to: '/institute/skills',
      cta: 'Manage skills',
    },
    {
      title: 'Invite your students',
      body: 'Students pick your institute from the list and ask to join. Approve them here.',
      done: data.students > 0,
      to: '/institute/settings',
      cta: 'Open settings',
    },
    {
      title: 'Review a hiring request',
      body: 'Approve it, or send it back with a note.',
      done: data.approvedRequests > 0,
      to: '/institute/requests',
      cta: 'Open requests',
    },
    {
      title: 'Send your first shortlist',
      body: 'Compare eligible students and confirm the list in one go.',
      done: data.dispatches > 0,
      to: '/institute/dispatches',
      cta: 'View shortlists',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Placement workspace"
        title={user?.institute?.name ?? 'Overview'}
        description={
          user?.institute
            ? `${user.institute.district}, ${user.institute.state} · AISHE ${user.institute.aisheCode}`
            : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card) => (
          <Link
            key={card.key}
            to={card.to}
            className="group rounded-2xl border border-border bg-card p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
          >
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-muted-foreground">{card.label}</span>
              <card.icon className="h-4 w-4 text-muted-foreground/60 transition-colors group-hover:text-primary" strokeWidth={1.9} />
            </div>
            <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{data[card.key]}</p>
            {card.key === 'students' && data.studentsLeaving > 0 ? (
              <p className="mt-1.5 text-[12px] text-warning">{data.studentsLeaving} leaving</p>
            ) : null}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <Card>
          <CardHeader>
            <CardTitle>Set up your workspace</CardTitle>
            <p className="text-[13px] text-muted-foreground">Five steps to get the season moving.</p>
          </CardHeader>
          <CardContent className="space-y-2">
            {setupSteps.map((step, index) => (
              <div
                key={step.title}
                className="flex flex-col gap-3 rounded-xl border border-border/70 p-4 transition-colors hover:border-border sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex gap-3">
                  <span
                    className={cn(
                      'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                      step.done ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {step.done ? <Check className="h-3 w-3" strokeWidth={3} /> : index + 1}
                  </span>
                  <div>
                    <p className={cn('text-[13px] font-medium', step.done ? 'text-muted-foreground' : 'text-foreground')}>
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{step.body}</p>
                  </div>
                </div>
                <Link
                  to={step.to}
                  className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-foreground transition-colors hover:text-primary"
                >
                  {step.cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Skill catalogue</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{data.skills}</p>
                <p className="mt-1.5 text-[12px] text-muted-foreground">skills published to students</p>
              </div>
              <Link to="/institute/skills" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                <Wrench className="h-3.5 w-3.5" />
                Manage
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Roles dispatched</span>
                <Badge variant="outline">{data.dispatches}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Notifications delivered</span>
                <Badge variant="outline">{data.notificationsSent}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Students registered</span>
                <Badge variant="outline">{data.students}</Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
