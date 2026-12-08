import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Lock, Send, ShieldAlert } from 'lucide-react';
import type { Announcement, ChannelThread } from '@placenet/shared';
import { CHANNEL_LABEL } from '@placenet/shared';
import { api, errorMessage } from '@/lib/api';
import { useCurrentUser } from '@/hooks/useAuth';
import { Alert, ErrorState, LoadingState, Spinner } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/form';
import { statusLabel, statusTone } from '@/lib/utils';
import { cn } from '@/lib/utils';

const threadKey = (channelId: string) => ['announcement', channelId] as const;

const timeOf = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

const dayOf = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * One conversation, shared by the three portals. The server decides whether the
 * viewer may write; this component only renders what it is allowed to do.
 */
export const AnnouncementThread = ({
  channelId,
  backTo,
  backLabel,
}: {
  channelId: string;
  backTo: string;
  backLabel: string;
}) => {
  const { user } = useCurrentUser();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [older, setOlder] = useState<Announcement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: threadKey(channelId),
    queryFn: () => api.get<ChannelThread>(`/announcements/channels/${channelId}`),
    refetchInterval: 30_000,
  });

  const send = useMutation({
    mutationFn: (body: string) => api.post(`/announcements/channels/${channelId}/messages`, { body }),
    onSuccess: () => {
      setDraft('');
      setNotice(null);
      void queryClient.invalidateQueries({ queryKey: threadKey(channelId) });
      void queryClient.invalidateQueries({ queryKey: ['announcement', 'unread'] });
      void queryClient.invalidateQueries({ queryKey: ['institute'] });
      void queryClient.invalidateQueries({ queryKey: ['recruiter'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  const closure = useMutation({
    mutationFn: (action: 'REQUEST' | 'APPROVE' | 'DECLINE') =>
      api.post(`/announcements/channels/${channelId}/closure`, { action }),
    onSuccess: () => {
      setNotice(null);
      void queryClient.invalidateQueries({ queryKey: threadKey(channelId) });
      void queryClient.invalidateQueries({ queryKey: ['institute'] });
      void queryClient.invalidateQueries({ queryKey: ['recruiter'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  const loadEarlier = useMutation({
    mutationFn: async () => {
      const oldest = [...older, ...(thread.data?.messages ?? [])][0];
      if (!oldest) return null;
      return api.get<ChannelThread>(`/announcements/channels/${channelId}?before=${encodeURIComponent(oldest.createdAt)}`);
    },
    onSuccess: (page) => {
      if (page) setOlder((current) => [...page.messages, ...current]);
    },
  });

  const messages = useMemo(() => [...older, ...(thread.data?.messages ?? [])], [older, thread.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (thread.isLoading) return <LoadingState label="Loading conversation" />;
  if (thread.isError) return <ErrorState message={errorMessage(thread.error)} onRetry={() => thread.refetch()} />;
  if (!thread.data) return null;

  const { channel } = thread.data;
  const closed = Boolean(channel.closedAt);
  const waitingForMe = channel.closureRequestedBy !== null && channel.closureRequestedBy !== channel.viewerSide;
  const waitingForThem = channel.closureRequestedBy !== null && channel.closureRequestedBy === channel.viewerSide;
  const canClose = channel.kind === 'RECRUITER_INSTITUTE' && channel.requestStatus === 'APPROVED' && !closed;

  let lastDay = '';

  return (
    <div className="space-y-4">
      <Link
        to={backTo}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {backLabel}
      </Link>

      <div className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
          <div className="min-w-0">
            <p className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              {CHANNEL_LABEL[channel.kind]}
            </p>
            <h1 className="mt-1 truncate text-[17px] font-medium text-foreground">{channel.requestTitle}</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {channel.instituteName ?? 'Institute'} · {channel.recruiterName ?? 'Recruiter'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={statusTone(channel.requestStatus)}>{statusLabel(channel.requestStatus)}</Badge>
            {closed ? (
              <Badge variant="secondary">
                <Lock className="mr-1 h-3 w-3" />
                Closed
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto p-4">
          {thread.data.hasMore && older.length === 0 ? (
            <div className="text-center">
              <Button variant="ghost" size="sm" onClick={() => loadEarlier.mutate()} disabled={loadEarlier.isPending}>
                {loadEarlier.isPending ? <Spinner /> : null}
                Load earlier messages
              </Button>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-muted-foreground">No messages yet.</p>
          ) : null}

          {messages.map((message) => {
            const day = dayOf(message.createdAt);
            const showDay = day !== lastDay;
            lastDay = day;
            const mine = message.senderId !== null && message.senderId === user?.id;
            const system = message.kind !== 'MANUAL';

            return (
              <div key={message.id} className="space-y-3">
                {showDay ? (
                  <p className="pt-2 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                    {day}
                  </p>
                ) : null}

                {system ? (
                  <div className="mx-auto max-w-[520px] rounded-lg border border-border bg-secondary px-3 py-2 text-center">
                    <p className="whitespace-pre-wrap text-[12.5px] text-secondary-foreground">{message.body}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{timeOf(message.createdAt)}</p>
                  </div>
                ) : (
                  <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                    <div className={cn('max-w-[75%] space-y-1', mine ? 'items-end text-right' : 'items-start')}>
                      <p className="text-[11px] text-muted-foreground">
                        {mine ? 'You' : (message.senderName ?? 'Someone')} · {timeOf(message.createdAt)}
                      </p>
                      <div
                        className={cn(
                          'whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed',
                          mine
                            ? 'bg-primary text-primary-foreground'
                            : 'border border-border bg-card text-card-foreground',
                        )}
                      >
                        {message.body}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-border p-4">
          {notice ? (
            <div className="mb-3">
              <Alert tone="error">{notice}</Alert>
            </div>
          ) : null}

          {closed ? (
            <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <Lock className="h-3.5 w-3.5" />
              This conversation is closed. It stays readable for 90 days.
            </p>
          ) : (
            <>
              {canClose ? (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {waitingForMe ? (
                    <>
                      <span className="text-[13px] text-muted-foreground">
                        The other side asked to close this request.
                      </span>
                      <Button size="sm" onClick={() => closure.mutate('APPROVE')} disabled={closure.isPending}>
                        <Check className="h-3.5 w-3.5" />
                        Approve closure
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => closure.mutate('DECLINE')}
                        disabled={closure.isPending}
                      >
                        Decline
                      </Button>
                    </>
                  ) : waitingForThem ? (
                    <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Waiting for the other side to answer your request to close.
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => closure.mutate('REQUEST')}
                      disabled={closure.isPending}
                    >
                      Request closure
                    </Button>
                  )}
                </div>
              ) : null}

              {channel.canPost ? (
                <div className="space-y-2">
                  <Textarea
                    rows={3}
                    value={draft}
                    maxLength={2000}
                    placeholder={
                      channel.kind === 'INSTITUTE_STUDENTS'
                        ? 'Write an announcement for the shortlisted students.'
                        : 'Write a message. Plain text only.'
                    }
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] text-muted-foreground">{draft.length}/2000</p>
                    <Button
                      size="sm"
                      disabled={send.isPending || draft.trim().length === 0}
                      onClick={() => send.mutate(draft.trim())}
                    >
                      {send.isPending ? <Spinner /> : <Send className="h-3.5 w-3.5" />}
                      Send
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] text-muted-foreground">
                  Only the placement cell posts here. You will see every update in this conversation.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
