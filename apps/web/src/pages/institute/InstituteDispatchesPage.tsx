import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import type { DispatchSummary } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { cn, formatDateTime } from '@/lib/utils';

export const InstituteDispatchesPage = () => {
  const dispatches = useQuery({
    queryKey: ['institute', 'dispatches'],
    queryFn: () => api.get<{ items: DispatchSummary[] }>('/institute/dispatches').then((response) => response.items),
  });

  if (dispatches.isLoading) return <LoadingState label="Loading shortlists" />;
  if (dispatches.isError) return <ErrorState message={errorMessage(dispatches.error)} onRetry={() => dispatches.refetch()} />;

  const items = dispatches.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shortlists sent"
        description="Every shortlist you have dispatched, and how many students have opened it."
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Send className="h-5 w-5" />}
          title="No shortlists sent yet"
          description="Open an approved request, choose a role and confirm your first shortlist."
          action={
            <Link to="/institute/requests" className={cn(buttonVariants({ size: 'sm' }))}>
              Go to requests
            </Link>
          }
        />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Recruiter</TH>
                <TH>Role</TH>
                <TH>Request</TH>
                <TH>Students</TH>
                <TH>Opened</TH>
                <TH>Sent</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((item) => (
                <TR key={item.roleId}>
                  <TD className="font-medium text-foreground">{item.recruiterName ?? <DeletedNotice kind="RECRUITER" />}</TD>
                  <TD>{item.roleTitle}</TD>
                  <TD className="text-muted-foreground">{item.requestTitle}</TD>
                  <TD>
                    <Badge variant="info">{item.recipientCount}</Badge>
                  </TD>
                  <TD>
                    <Badge variant={item.readCount === item.recipientCount ? 'success' : 'outline'}>
                      {item.readCount}/{item.recipientCount}
                    </Badge>
                  </TD>
                  <TD className="text-muted-foreground">{formatDateTime(item.dispatchedAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}
    </div>
  );
};
