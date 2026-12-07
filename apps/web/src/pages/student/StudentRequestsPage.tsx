import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, MessageSquare, Scale, X } from 'lucide-react';
import type { StudentRequest } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/feedback';
import { Segmented } from '@/components/ui/segmented';
import { cn, formatDate, statusLabel, statusTone } from '@/lib/utils';

const groups = [
  { value: 'ACTIVE' as const, label: 'Active' },
  { value: 'CLOSED' as const, label: 'Closed' },
];

const CompareDialog = ({ request, onClose }: { request: StudentRequest; onClose: () => void }) => (
  <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
    <DialogContent
      title="How you match this request"
      description={`${request.title} · ${request.recruiterName ?? 'Recruiter'}`}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4 rounded-xl border border-border bg-secondary p-4">
          <p className="text-3xl font-medium text-foreground">
            {request.skillMatch.percent === null ? '—' : `${request.skillMatch.percent}%`}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {request.skillMatch.total === 0
              ? 'This request does not ask for specific skills.'
              : `${request.skillMatch.matched} of ${request.skillMatch.total} requested skills are on your profile.`}
            <span className="mt-1 block">Skills do not affect the shortlist; it is based on your academic record.</span>
          </p>
        </div>

        {request.skillMatch.skills.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {request.skillMatch.skills.map((skill) => (
              <li key={skill.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
                <span className="text-foreground">{skill.name}</span>
                {skill.matched ? (
                  <span className="flex items-center gap-1 text-success">
                    <Check className="h-3.5 w-3.5" /> You have this
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <X className="h-3.5 w-3.5" /> Not on your profile
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        <p className="text-[12px] text-muted-foreground">
          Add skills from the global catalogue on your profile to improve this match.
        </p>
      </div>
    </DialogContent>
  </Dialog>
);

export const StudentRequestsPage = () => {
  const [group, setGroup] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [comparing, setComparing] = useState<StudentRequest | null>(null);

  const requests = useQuery({
    queryKey: ['student', 'requests', group],
    queryFn: () =>
      api.get<{ items: StudentRequest[] }>(`/student/me/requests?group=${group}`).then((response) => response.items),
  });

  if (requests.isError) return <ErrorState message={errorMessage(requests.error)} onRetry={() => requests.refetch()} />;

  const items = requests.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Requests"
        description="Every request your placement cell shortlisted you for. Read the announcements and see how your skills compare."
      />

      <Segmented value={group} options={groups} onChange={setGroup} size="sm" />

      {requests.isLoading ? (
        <LoadingState label="Loading requests" />
      ) : items.length === 0 ? (
        <EmptyState
          title={group === 'ACTIVE' ? 'No active requests' : 'Nothing closed yet'}
          description={
            group === 'ACTIVE'
              ? 'When your placement cell shortlists you for a recruiter, the request appears here.'
              : 'Requests that have been closed stay readable here for 90 days.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((request) => {
            const chat = request.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');
            return (
              <div key={request.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/student/requests/${request.id}`}
                      className="block truncate text-[15px] font-medium text-foreground hover:underline"
                    >
                      {request.title}
                    </Link>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {request.recruiterName ?? 'Recruiter'}
                      {' · '}
                      {formatDate(request.updatedAt)}
                    </p>
                  </div>
                  <Badge variant={statusTone(request.status)}>{statusLabel(request.status)}</Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    to={`/student/requests/${request.id}`}
                    className={cn(buttonVariants({ size: 'sm' }))}
                  >
                    Open request
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>

                  {chat ? (
                    <Link
                      to={`/student/chats/${chat.id}`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Announcements
                      {chat.unread > 0 ? (
                        <span className="ml-1 rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
                          {chat.unread}
                        </span>
                      ) : null}
                    </Link>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setComparing(request)}
                    className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Compare skills
                    {request.skillMatch.percent !== null ? (
                      <span className="ml-1 text-[11px] text-muted-foreground">{request.skillMatch.percent}%</span>
                    ) : null}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {comparing ? <CompareDialog request={comparing} onClose={() => setComparing(null)} /> : null}
    </div>
  );
};
