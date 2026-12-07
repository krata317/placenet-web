import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, ClipboardList, Plus } from 'lucide-react';
import type { HiringRequest, RecruiterProfile } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

export const RecruiterDashboardPage = () => {
  const profile = useQuery({
    queryKey: ['recruiter', 'profile'],
    queryFn: () => api.get<RecruiterProfile>('/recruiter/profile'),
  });

  const requests = useQuery({
    queryKey: ['recruiter', 'requests'],
    queryFn: () => api.get<{ items: HiringRequest[] }>('/recruiter/requests').then((response) => response.items),
  });

  if (profile.isLoading || requests.isLoading) return <LoadingState label="Loading your workspace" />;
  if (profile.isError) return <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />;
  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const detail = profile.data as RecruiterProfile;
  const list = requests.data ?? [];

  const counts = {
    draft: list.filter((item) => item.status === 'DRAFT').length,
    submitted: list.filter((item) => item.status === 'SUBMITTED').length,
    approved: list.filter((item) => item.status === 'APPROVED').length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Recruiter workspace"
        title={detail.companyName}
        description="One place for every campus you hire from."
        actions={
          <Link to="/recruiter/requests/new" className={cn(buttonVariants())}>
            <Plus className="h-4 w-4" />
            New request
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Drafts', value: counts.draft },
          { label: 'In review', value: counts.submitted },
          { label: 'Approved', value: counts.approved },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <p className="text-[13px] font-medium text-muted-foreground">{stat.label}</p>
            <p className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Company profile</CardTitle>
          <Link
            to="/recruiter/profile"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Building2 className="h-3.5 w-3.5" />
            Edit
          </Link>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-[13px]">
            <p className="font-medium text-foreground">{detail.companyName}</p>
            <p className="text-muted-foreground">
              {detail.contactPersonName} · {detail.contactPhone}
            </p>
            <p className="text-muted-foreground">{detail.email}</p>
          </div>
          {detail.website ? (
            <a
              href={detail.website}
              target="_blank"
              rel="noreferrer noopener"
              className="text-[13px] font-medium text-foreground hover:text-primary"
            >
              {detail.website.replace(/^https?:\/\//, '')}
            </a>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent requests</CardTitle>
          <Link
            to="/recruiter/requests"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            See all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {list.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<ClipboardList className="h-5 w-5" />}
                title="No requests yet"
                description="A request groups the roles you're hiring for, with its own criteria for each."
                action={
                  <Link to="/recruiter/requests/new" className={cn(buttonVariants({ size: 'sm' }))}>
                    Create your first request
                  </Link>
                }
              />
            </div>
          ) : (
            <TableWrap className="rounded-t-none rounded-b-2xl border-0 shadow-none">
              <Table>
                <THead>
                  <TR>
                    <TH>Request</TH>
                    <TH>Institute</TH>
                    <TH>Roles</TH>
                    <TH>Status</TH>
                    <TH>Created</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {list.slice(0, 6).map((request) => (
                    <TR key={request.id}>
                      <TD className="font-medium">{request.title}</TD>
                      <TD className="text-muted-foreground">
                        {request.instituteDeleted ? <DeletedNotice kind="INSTITUTE" /> : request.instituteName}
                      </TD>
                      <TD className="tabular-nums">{request.shortlistCount}</TD>
                      <TD>
                        <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                      </TD>
                      <TD className="text-muted-foreground">{formatDate(request.createdAt)}</TD>
                      <TD className="text-right">
                        <Link to={`/recruiter/requests/${request.id}`} className="text-[13px] font-medium text-foreground hover:text-primary">
                          Open
                        </Link>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
