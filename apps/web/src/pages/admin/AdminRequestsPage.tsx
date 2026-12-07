import { useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { HISTORY_PREVIEW_LIMIT, REGISTRATION_WINDOW_DAYS } from '@placenet/shared';
import type { RegistrationRequestStatus } from '@placenet/shared';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { useAdminRequests } from '@/hooks/useAdmin';
import { RegistrationRequestCard } from './RegistrationRequestCard';
import { api, errorMessage } from '@/lib/api';

const filters: { value: 'PENDING' | 'ALL' | RegistrationRequestStatus; label: string }[] = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
];

export const AdminRequestsPage = () => {
  const [filter, setFilter] = useState<(typeof filters)[number]['value']>('PENDING');
  const [search, setSearch] = useState('');
  const [clearing, setClearing] = useState(false);
  const queryClient = useQueryClient();

  const requests = useAdminRequests(filter === 'ALL' ? undefined : filter);

  const clearHistory = useMutation({
    mutationFn: () => api.delete<{ removed: number }>('/admin/requests/history'),
    onSuccess: () => {
      setClearing(false);
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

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
        description={`Approve or reject the institutes and recruiters that asked to join. An unanswered request is rejected automatically after ${REGISTRATION_WINDOW_DAYS} days.`}
        actions={
          filter !== 'PENDING' ? (
            <Button variant="outline" onClick={() => setClearing(true)}>
              <Trash2 className="h-4 w-4" />
              Clear history
            </Button>
          ) : undefined
        }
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
        Rejected applicants are not blocked: they can register again with more detail. Only the latest{' '}
        {HISTORY_PREVIEW_LIMIT} decided requests are kept; clearing removes them.
      </p>

      <Button variant="ghost" size="sm" onClick={() => requests.refetch()} disabled={requests.isFetching}>
        Refresh
      </Button>

      <ConfirmDialog
        open={clearing}
        onOpenChange={(open) => (open ? undefined : setClearing(false))}
        title="Clear decided requests?"
        description="Approved and rejected applications are deleted. The institutes and recruiters they created, and every account, are untouched."
        confirmLabel="Clear"
        onConfirm={() => clearHistory.mutate()}
        busy={clearHistory.isPending}
      />
    </div>
  );
};
