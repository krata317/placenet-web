import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ListChecks, MessageSquare, Search, Users } from 'lucide-react';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { Segmented } from '@/components/ui/segmented';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

const groups = [
  { value: 'ACTIVE' as const, label: 'Active' },
  { value: 'CLOSED' as const, label: 'Closed' },
];

const Unread = ({ count }: { count: number }) =>
  count > 0 ? (
    <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">{count}</span>
  ) : null;

export const InstituteRequestsPage = () => {
  const [group, setGroup] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const requests = useQuery({
    queryKey: ['institute', 'requests', group, query],
    queryFn: () => {
      const params = new URLSearchParams({ group });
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
        description="Approve a request to open its shortlist, or send it back with a note. Every request keeps two conversations."
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented value={group} options={groups} onChange={setGroup} size="sm" />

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
          title={group === 'ACTIVE' ? 'No active requests' : 'Nothing closed yet'}
          description={
            group === 'ACTIVE'
              ? 'New requests from recruiters appear here as soon as they are sent.'
              : 'Rejected requests and requests closed by agreement appear here.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((request) => {
            const recruiterChat = request.channels.find((channel) => channel.kind === 'RECRUITER_INSTITUTE');
            const studentChat = request.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');
            return (
              <div key={request.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/institute/requests/${request.id}`}
                      className="block truncate text-[15px] font-medium text-foreground hover:underline"
                    >
                      {request.title}
                    </Link>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {request.recruiterDeleted ? <DeletedNotice kind="RECRUITER" /> : request.recruiterName}
                      {' · '}
                      {formatDate(request.updatedAt)}
                    </p>
                  </div>
                  <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    to={`/institute/requests/${request.id}`}
                    className={cn(buttonVariants({ size: 'sm' }))}
                  >
                    Open request
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  {recruiterChat ? (
                    <Link
                      to={`/institute/chats/${recruiterChat.id}`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Recruiter chat
                      <Unread count={recruiterChat.unread} />
                    </Link>
                  ) : null}

                  {studentChat ? (
                    <Link
                      to={`/institute/chats/${studentChat.id}`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                    >
                      <Users className="h-3.5 w-3.5" />
                      Student chat
                      <Unread count={studentChat.unread} />
                    </Link>
                  ) : null}

                  {request.status === 'APPROVED' ? (
                    <Link
                      to={`/institute/requests/${request.id}/shortlist`}
                      className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      {request.shortlistCount > 0 ? 'View shortlist' : 'Build shortlist'}
                    </Link>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
