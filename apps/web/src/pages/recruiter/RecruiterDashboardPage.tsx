import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, ClipboardList, PencilLine, Plus } from 'lucide-react';
import type { HiringRequest, RecruiterProfile } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Stat } from '@/components/ui/stat';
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

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Drafts" value={counts.draft} hint="Not sent to an institute yet" icon={<PencilLine className="h-4 w-4" />} />
        <Stat
          label="In review"
          value={counts.submitted}
          hint="Waiting for the placement cell"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <Stat
          label="Approved"
          value={counts.approved}
          hint="Shortlisting is open"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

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
                description="A request is one job, sent to one institute with its academic criteria."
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
                    <TH>Shortlisted</TH>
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
                        <Link to={`/recruiter/requests/${request.id}`} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                          Open request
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
