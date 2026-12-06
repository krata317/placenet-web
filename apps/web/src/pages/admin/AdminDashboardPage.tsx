import { Link } from 'react-router-dom';
import { Building2, ClipboardCheck, GraduationCap, Users } from 'lucide-react';
import { ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminRequests, useAdminStats } from '@/hooks/useAdmin';
import { RegistrationRequestCard } from './RegistrationRequestCard';
import { errorMessage } from '@/lib/api';

export const AdminDashboardPage = () => {
  const stats = useAdminStats();
  const requests = useAdminRequests('PENDING');

  if (stats.isError) return <ErrorState message={errorMessage(stats.error)} onRetry={() => stats.refetch()} />;
  if (stats.isLoading) return <LoadingState label="Loading the platform overview" />;

  const data = stats.data!;
  const cards = [
    { label: 'Institutes', value: data.institutes, to: '/admin/institutes', icon: Building2 },
    { label: 'Students', value: data.students, to: '/admin/institutes', icon: GraduationCap },
    { label: 'Recruiters', value: data.recruiters, to: '/admin/recruiters', icon: Users },
    { label: 'Waiting for you', value: data.pendingRequests, to: '/admin/requests', icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform overview"
        description="Every institute and recruiter on Placenet, and the requests waiting for a decision."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className="group rounded-2xl border border-border bg-card p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
          >
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-muted-foreground">{card.label}</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <card.icon className="h-4 w-4" strokeWidth={1.9} />
              </span>
            </div>
            <p className="mt-4 text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
              {card.value}
            </p>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Waiting for a decision</CardTitle>
            <p className="text-[13px] text-muted-foreground">New institutes and recruiters, newest first.</p>
          </div>
          <Link to="/admin/requests" className="text-[13px] font-medium text-foreground hover:text-primary">
            See all
          </Link>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.isLoading ? (
            <p className="text-[13px] text-muted-foreground">Loading requests…</p>
          ) : (requests.data ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-[13px] text-muted-foreground">
              Nothing is waiting. New requests appear here as soon as they are sent.
            </p>
          ) : (
            (requests.data ?? []).slice(0, 5).map((request) => <RegistrationRequestCard key={request.id} request={request} />)
          )}
        </CardContent>
      </Card>
    </div>
  );
};
