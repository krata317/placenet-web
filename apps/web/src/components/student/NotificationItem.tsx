import { ArrowUpRight } from 'lucide-react';
import type { NotificationRecord } from '@placenet/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/utils';
import { cn } from '@/lib/utils';

export const NotificationItem = ({
  notification,
  onMarkRead,
  busy,
}: {
  notification: NotificationRecord;
  onMarkRead?: (id: string) => void;
  busy?: boolean;
}) => {
  const unread = !notification.readAt;

  return (
    <article
      className={cn(
        'rounded-xl border p-4 transition-colors',
        unread ? 'border-primary/25 bg-primary/[0.03]' : 'border-border bg-card',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {unread ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /> : null}
            <h3 className="text-[13px] font-semibold text-foreground">{notification.title}</h3>
            <Badge variant={unread ? 'info' : 'outline'}>{unread ? 'Unread' : 'Read'}</Badge>
          </div>
          <p className="text-[12px] text-muted-foreground">
            {notification.recruiterName} · {notification.roleTitle} · {formatDateTime(notification.createdAt)}
          </p>
        </div>

        <a
          href={notification.registrationUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-input bg-card px-2.5 py-1.5 text-[12px] font-medium text-foreground shadow-xs transition-colors hover:bg-accent"
        >
          View role
          <ArrowUpRight className="h-3 w-3" />
        </a>
      </div>

      <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-muted-foreground">{notification.message}</p>

      {unread && onMarkRead ? (
        <div className="mt-3">
          <Button variant="ghost" size="sm" onClick={() => onMarkRead(notification.id)} disabled={busy}>
            Mark as read
          </Button>
        </div>
      ) : null}
    </article>
  );
};
