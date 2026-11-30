import type { ReviewEvent } from '@placenet/shared';
import { formatDateTime, statusLabel } from '@/lib/utils';

const actionLabel = (action: string): string =>
  ({
    REQUEST_SUBMITTED: 'Submitted for review',
    REQUEST_APPROVED: 'Approved',
    REQUEST_REJECTED: 'Rejected',
    REQUEST_CHANGES_REQUESTED: 'Changes requested',
  })[action] ?? action;

export const ReviewHistory = ({ events }: { events: ReviewEvent[] }) => {
  if (events.length === 0) {
    return <p className="text-[13px] text-muted-foreground">Nothing yet.</p>;
  }

  return (
    <ol className="relative space-y-5">
      <span className="absolute bottom-2 left-[5px] top-2 w-px bg-border" aria-hidden />
      {events.map((event) => (
        <li key={event.id} className="relative pl-6">
          <span className="absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-card bg-primary ring-1 ring-border" />
          <p className="text-[13px] font-medium text-foreground">{actionLabel(event.action)}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {event.fromStatus ? `${statusLabel(event.fromStatus)} → ` : ''}
            {statusLabel(event.toStatus)} ·{' '}
            {event.actorRole === 'INSTITUTE_ADMIN'
              ? 'Placement cell'
              : event.actorRole === 'SYSTEM'
                ? 'Placenet'
                : 'Recruiter'}{' '}
            · {formatDateTime(event.at)}
          </p>
          {event.note ? (
            <p className="mt-1.5 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-[13px] text-foreground">
              {event.note}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
};
