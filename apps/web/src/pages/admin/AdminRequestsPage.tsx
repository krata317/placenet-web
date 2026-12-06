import { useState } from 'react';
import { Search } from 'lucide-react';
import type { RegistrationRequestStatus } from '@placenet/shared';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { useAdminRequests } from '@/hooks/useAdmin';
import { RegistrationRequestCard } from './RegistrationRequestCard';
import { errorMessage } from '@/lib/api';

const filters: { value: 'PENDING' | 'ALL' | RegistrationRequestStatus; label: string }[] = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
];

export const AdminRequestsPage = () => {
  const [filter, setFilter] = useState<(typeof filters)[number]['value']>('PENDING');
  const [search, setSearch] = useState('');

  const requests = useAdminRequests(filter === 'ALL' ? undefined : filter);

  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const needle = search.trim().toLowerCase();
  const items = (requests.data ?? []).filter((request) => {
    if (!needle) return true;
    return [request.instituteName, request.companyName, request.email, request.aisheCode]
      .filter(Boolean)
      .some((value) => (value as string).toLowerCase().includes(needle));
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Registration requests"
        description="Approve or reject the institutes and recruiters that asked to join. Every decision sends an email."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented value={filter} options={filters} onChange={setFilter} />
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search requests" className="pl-9" />
        </div>
      </div>

      {requests.isLoading ? (
        <LoadingState label="Loading requests" />
      ) : items.length === 0 ? (
        <EmptyState
          title={filter === 'PENDING' ? 'Nothing is waiting' : 'No requests here'}
          description={
            filter === 'PENDING'
              ? 'New institute and recruiter requests appear here as soon as they are sent.'
              : 'Try another filter.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((request) => (
            <RegistrationRequestCard key={request.id} request={request} />
          ))}
        </div>
      )}

      <p className="text-[12px] text-muted-foreground">
        Rejected applicants are not blocked: they can register again with more detail.
      </p>

      <Button variant="ghost" size="sm" onClick={() => requests.refetch()} disabled={requests.isFetching}>
        Refresh
      </Button>
    </div>
  );
};
