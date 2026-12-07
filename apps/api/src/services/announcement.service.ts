import type { Announcement, ChannelThread } from '@placenet/shared';
import { ANNOUNCEMENT_PAGE_SIZE, ANNOUNCEMENT_RETENTION_DAYS } from '@placenet/shared';
import { announcementRepository } from '../repositories/announcement.repository';
import { requestRepository } from '../repositories/request.repository';
import { forbidden, notFound, conflict } from '../lib/errors';
import type { Role } from '@placenet/shared';

/**
 * Announcements: the two conversations a hiring request opens.
 *
 * Authorisation is membership, not role: `channel_members` is written when a
 * channel is opened, and every read and write re-checks it. A channel that
 * this account is not in simply does not exist for it (404, never 403), so
 * channel ids cannot be probed.
 */

export type Viewer = { id: string; role: Role };

const SIDE_LABEL: Record<'RECRUITER' | 'INSTITUTE', string> = {
  RECRUITER: 'The recruiter',
  INSTITUTE: 'The placement cell',
};

const canWrite = (kind: 'RECRUITER_INSTITUTE' | 'INSTITUTE_STUDENTS', role: Role): boolean =>
  kind === 'RECRUITER_INSTITUTE' ? role === 'RECRUITER' || role === 'INSTITUTE_ADMIN' : role === 'INSTITUTE_ADMIN';

export const announcementService = {
  /**
   * One page of a conversation, oldest first. Opening it also marks it read,
   * which is what clears the unread badge on the request list.
   */
  async thread(channelId: string, viewer: Viewer, before: string | null = null): Promise<ChannelThread> {
    const context = await announcementRepository.context(channelId, viewer.id, viewer.role);
    if (!context) throw notFound("We couldn't find that conversation.");

    const messages = await announcementRepository.messages(channelId, before, ANNOUNCEMENT_PAGE_SIZE + 1);
    const hasMore = messages.length > ANNOUNCEMENT_PAGE_SIZE;
    const page = hasMore ? messages.slice(1) : messages;

    // Only opening the live view counts as reading; paging back through older
    // messages must not clear a badge for something the reader has not seen.
    if (!context.closedAt && !before) {
      await announcementRepository.markRead(channelId, viewer.id);
    }

    return {
      channel: {
        id: context.id,
        kind: context.kind,
        requestId: context.requestId,
        requestTitle: context.requestTitle,
        requestStatus: context.requestStatus as ChannelThread['channel']['requestStatus'],
        recruiterName: context.recruiterName,
        instituteName: context.instituteName,
        closedAt: context.closedAt,
        canPost: !context.closedAt && canWrite(context.kind, viewer.role),
        closureRequestedBy: context.closureRequestedBy,
        viewerSide: context.viewerSide,
      },
      messages: page as Announcement[],
      hasMore,
    };
  },

  /** Writes a manual announcement. Plain text only, and never into a closed chat. */
  async post(channelId: string, viewer: Viewer, body: string): Promise<Announcement> {
    const context = await announcementRepository.context(channelId, viewer.id, viewer.role);
    if (!context) throw notFound("We couldn't find that conversation.");
    if (context.closedAt) throw conflict('This conversation is closed.');
    if (!canWrite(context.kind, viewer.role)) {
      throw forbidden('You can read this conversation but not post in it.');
    }

    const id = await announcementRepository.post(channelId, viewer.id, 'MANUAL', body);
    const message = await announcementRepository.messageById(id);
    if (!message) throw notFound('Your message could not be loaded.');
    return message as Announcement;
  },

  /**
   * The closure handshake. Either side asks, the other answers; only approval
   * closes the request. Students never take part in it.
   */
  async closure(channelId: string, viewer: Viewer, action: 'REQUEST' | 'APPROVE' | 'DECLINE', note: string | null): Promise<void> {
    const context = await announcementRepository.context(channelId, viewer.id, viewer.role);
    if (!context) throw notFound("We couldn't find that conversation.");
    if (viewer.role !== 'RECRUITER' && viewer.role !== 'INSTITUTE_ADMIN') {
      throw forbidden('Only the recruiter or the placement cell can close a request.');
    }
    if (context.closedAt) throw conflict('This request is already closed.');
    if (context.requestStatus !== 'APPROVED') {
      throw conflict('Only an approved request can be closed.');
    }

    const side = viewer.role === 'RECRUITER' ? 'RECRUITER' : 'INSTITUTE';

    if (action === 'REQUEST') {
      if (context.closureRequestedBy === side) throw conflict('You have already asked to close this request.');
      if (context.closureRequestedBy) throw conflict('The other side has already asked to close this request. Answer it instead.');
      const opened = await requestRepository.requestClosure(context.requestId, side);
      if (!opened) throw conflict('This request cannot be closed right now.');
      await announcementRepository.post(
        channelId,
        null,
        'CLOSURE_REQUEST',
        `${SIDE_LABEL[side]} asked to close this request.${note ? `\n\nNote: ${note}` : ''}`,
      );
      return;
    }

    if (!context.closureRequestedBy) throw conflict('Nobody has asked to close this request.');
    if (context.closureRequestedBy === side) throw conflict('The other side has to answer your request.');

    const result = await requestRepository.resolveClosure({
      requestId: context.requestId,
      side,
      approve: action === 'APPROVE',
      actorId: viewer.id,
    });
    if (!result.closed && action === 'APPROVE') throw conflict('This request cannot be closed right now.');

    if (action === 'APPROVE') {
      await announcementRepository.post(channelId, null, 'CLOSURE_APPROVED', 'The request is now closed. This conversation is read-only.');
      await announcementRepository.closeForRequest(context.requestId);
      const studentChannel = await announcementRepository.studentChannelId(context.requestId);
      if (studentChannel) {
        await announcementRepository.post(
          studentChannel,
          null,
          'SYSTEM',
          'This request is now closed. This conversation stays readable for 90 days.',
        );
      }
    } else {
      await announcementRepository.post(channelId, null, 'CLOSURE_DECLINED', 'The request to close this request was declined.');
    }
  },

  /** Deletes conversations that have been closed past the retention window. */
  async purgeExpired(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - ANNOUNCEMENT_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
    return announcementRepository.purgeClosed(cutoff);
  },

  async unread(accountId: string): Promise<number> {
    return announcementRepository.unreadForAccount(accountId);
  },
};
