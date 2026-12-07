import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MessageSquare, Pencil, Plus } from 'lucide-react';
import type { HiringRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { DeletedNotice } from '@/components/shared/DeletedNotice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

const groups = [
  { value: 'ACTIVE' as const, label: 'Active' },
  { value: 'CLOSED' as const, label: 'Closed' },
];

export const RecruiterRequestsPage = () => {
  const [group, setGroup] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');

  const requests = useQuery({
    queryKey: ['recruiter', 'requests', group],
    queryFn: () =>
      api.get<{ items: HiringRequest[] }>(`/recruiter/requests?group=${group}`).then((response) => response.items),
  });

  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const items = requests.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hiring requests"
        description="Every request you have sent. Open a request to read its conversation with the placement cell."
        actions={
          <Link to="/recruiter/requests/new" className={cn(buttonVariants())}>
            <Plus className="h-4 w-4" />
            New request
          </Link>
        }
      />

      <Segmented value={group} options={groups} onChange={setGroup} size="sm" />

      {requests.isLoading ? (
        <LoadingState label="Loading requests" />
      ) : items.length === 0 ? (
        <EmptyState
          title={group === 'ACTIVE' ? 'No active requests' : 'Nothing closed yet'}
          description={
            group === 'ACTIVE'
              ? 'Send a request to an institute to start the conversation.'
              : 'Requests you or the institute close will appear here.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((request) => {
            const chat = request.channels.find((channel) => channel.kind === 'RECRUITER_INSTITUTE');
            return (
              <div key={request.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/recruiter/requests/${request.id}`}
                      className="block truncate text-[15px] font-medium text-foreground hover:underline"
                    >
                      {request.title}
                    </Link>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {request.instituteDeleted ? <DeletedNotice kind="INSTITUTE" /> : request.instituteName}
                      {' · '}
                      {formatDate(request.updatedAt)}
                    </p>
                  </div>
                  <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    to={`/recruiter/requests/${request.id}`}
                    className={cn(buttonVariants({ size: 'sm' }))}
                  >
                    Open request
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  {chat ? (
                    <Link
                      to={`/recruiter/chats/${chat.id}`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Chat with institute
                      {chat.unread > 0 ? (
                        <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
                          {chat.unread}
                        </span>
                      ) : null}
                    </Link>
                  ) : null}

                  {request.status === 'CHANGES_REQUESTED' ? (
                    <Link
                      to={`/recruiter/requests/${request.id}/edit`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit and resend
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
