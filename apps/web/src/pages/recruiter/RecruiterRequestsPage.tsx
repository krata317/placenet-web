import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

export const RecruiterRequestsPage = () => {
  const requests = useQuery({
    queryKey: ['recruiter', 'requests'],
    queryFn: () => api.get<{ items: HiringRequest[] }>('/recruiter/requests').then((response) => response.items),
  });

  if (requests.isLoading) return <LoadingState label="Loading requests" />;
  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const list = requests.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hiring requests"
        description="Every request you've sent, and where each one stands."
        actions={
          <Link to="/recruiter/requests/new" className={cn(buttonVariants())}>
            <Plus className="h-4 w-4" />
            New request
          </Link>
        }
      />

      {list.length === 0 ? (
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
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Request</TH>
                <TH>Roles</TH>
                <TH>Status</TH>
                <TH>Created</TH>
                <TH>Sent</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {list.map((request) => (
                <TR key={request.id}>
                  <TD className="font-medium text-foreground">{request.title}</TD>
                  <TD className="tabular-nums">{request.roles.length}</TD>
                  <TD>
                    <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">{formatDate(request.createdAt)}</TD>
                  <TD className="text-muted-foreground">{formatDate(request.submittedAt)}</TD>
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
    </div>
  );
};
