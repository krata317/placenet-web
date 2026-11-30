import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, Search } from 'lucide-react';
import type { HiringRequest, RequestStatus } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { TD, TH, TBody, THead, TR, Table, TableWrap } from '@/components/ui/table';
import { formatDate, statusLabel, statusTone } from '@/lib/utils';

const filters: { value: RequestStatus | 'ALL'; label: string }[] = [
  { value: 'SUBMITTED', label: 'Awaiting review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'CHANGES_REQUESTED', label: 'Changes' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
];

export const InstituteRequestsPage = () => {
  const [status, setStatus] = useState<RequestStatus | 'ALL'>('SUBMITTED');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const requests = useQuery({
    queryKey: ['institute', 'requests', status, query],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status !== 'ALL') params.set('status', status);
      if (query) params.set('q', query);
      return api.get<{ items: HiringRequest[] }>(`/institute/requests?${params.toString()}`).then((response) => response.items);
    },
  });

  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const items = requests.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hiring requests"
        description="Approve a request to open its roles for shortlisting, or send it back with a note."
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <Segmented value={status} options={filters} onChange={setStatus} size="sm" />
        </div>

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(search.trim());
          }}
        >
          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search request or recruiter"
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>

      {requests.isLoading ? (
        <LoadingState label="Loading requests" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title={status === 'SUBMITTED' ? 'Nothing is waiting for review' : 'No requests in this view'}
          description={
            status === 'SUBMITTED'
              ? 'Approved requests move to the Approved tab, where you can shortlist students.'
              : 'New requests will appear here as recruiters send them.'
          }
          action={
            status === 'SUBMITTED' ? (
              <Button variant="outline" size="sm" onClick={() => setStatus('APPROVED')}>
                View approved requests
              </Button>
            ) : undefined
          }
        />
      ) : (
        <TableWrap>
          <Table>
            <THead>
              <TR>
                <TH>Request</TH>
                <TH>Recruiter</TH>
                <TH>Roles</TH>
                <TH>Status</TH>
                <TH>Received</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {items.map((request) => (
                <TR key={request.id}>
                  <TD className="font-medium text-foreground">{request.title}</TD>
                  <TD>{request.recruiterDeleted ? <DeletedNotice kind="RECRUITER" /> : request.recruiterName}</TD>
                  <TD className="tabular-nums">{request.roles.length}</TD>
                  <TD>
                    <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">{formatDate(request.submittedAt)}</TD>
                  <TD className="text-right">
                    <Link to={`/institute/requests/${request.id}`} className="text-[13px] font-medium text-foreground hover:text-primary">
                      Review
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
