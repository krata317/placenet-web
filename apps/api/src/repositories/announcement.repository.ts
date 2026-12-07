import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { ChannelKind, ChannelRef } from '@placenet/shared';

/**
 * Announcement channels and their messages.
 *
 * A request opens two of them: recruiter <-> institute (both sides write) and
 * institute -> shortlisted students (the institute writes, students read).
 * Membership is the whole authorisation model: you can only see a channel if
 * you are in `channel_members`, and only members can read its history.
 */

const addMembers = async (channelId: string, accountIds: string[]): Promise<void> => {
  const unique = [...new Set(accountIds.filter(Boolean))];
  if (unique.length === 0) return;
  await db.execute(
    `INSERT INTO channel_members (channel_id, account_id)
     SELECT $1, unnest($2::text[])
     ON CONFLICT DO NOTHING`,
    [channelId, unique],
  );
};

export const announcementRepository = {
  /**
   * The recruiter <-> institute channel. Created the first time the request is
   * sent; calling it again is a no-op. Every administrator of the institute is
   * a member, so a replacement admin sees the same conversation.
   */
  async openRecruiterChannel(requestId: string, recruiterId: string, instituteId: string): Promise<string> {
    const id = await withTransaction(async (tx) => {
      const row = await tx.queryOne<{ id: string }>(
        `INSERT INTO announcement_channels (id, request_id, kind, created_at)
         VALUES ($1, $2, 'RECRUITER_INSTITUTE', $3)
         ON CONFLICT (request_id, kind) DO UPDATE SET kind = EXCLUDED.kind
         RETURNING id`,
        [newId('chn'), requestId, nowIso()],
      );
      if (!row) throw new Error('Could not open the conversation.');
      const admins = await tx.query<{ account_id: string }>(
        'SELECT account_id FROM institute_admins WHERE institute_id = $1',
        [instituteId],
      );
      await tx.execute(
        `INSERT INTO channel_members (channel_id, account_id)
         SELECT $1, unnest($2::text[])
         ON CONFLICT DO NOTHING`,
        [row.id, [recruiterId, ...admins.map((admin) => admin.account_id)]],
      );
      return row.id;
    });
    return id;
  },

  /** The institute -> shortlisted students channel, opened on dispatch. */
  async openStudentChannel(requestId: string, instituteId: string, studentIds: string[]): Promise<string> {
    return withTransaction(async (tx) => {
      const row = await tx.queryOne<{ id: string }>(
        `INSERT INTO announcement_channels (id, request_id, kind, created_at)
         VALUES ($1, $2, 'INSTITUTE_STUDENTS', $3)
         ON CONFLICT (request_id, kind) DO UPDATE SET kind = EXCLUDED.kind
         RETURNING id`,
        [newId('chn'), requestId, nowIso()],
      );
      if (!row) throw new Error('Could not open the conversation.');

      const admins = await tx.query<{ account_id: string }>(
        'SELECT account_id FROM institute_admins WHERE institute_id = $1',
        [instituteId],
      );
      const students = studentIds.length
        ? await tx.query<{ account_id: string | null }>(
            'SELECT account_id FROM students WHERE id = ANY($1::text[]) AND deleted_at IS NULL',
            [studentIds],
          )
        : [];

      await tx.execute(
        `INSERT INTO channel_members (channel_id, account_id)
         SELECT $1, unnest($2::text[])
         ON CONFLICT DO NOTHING`,
        [
          row.id,
          [...admins.map((admin) => admin.account_id), ...students.map((student) => student.account_id).filter((id): id is string => Boolean(id))],
        ],
      );
      return row.id;
    });
  },

  /** Adds late additions to the student channel without opening a second one. */
  async addStudentMembers(channelId: string, studentIds: string[]): Promise<void> {
    if (studentIds.length === 0) return;
    const students = await db.query<{ account_id: string | null }>(
      'SELECT account_id FROM students WHERE id = ANY($1::text[]) AND deleted_at IS NULL',
      [studentIds],
    );
    await addMembers(
      channelId,
      students.map((student) => student.account_id).filter((id): id is string => Boolean(id)),
    );
  },

  /** Every channel this account can see, for a set of requests, with unread counts. */
  async channelsForRequests(requestIds: string[], accountId: string): Promise<Map<string, ChannelRef[]>> {
    if (requestIds.length === 0) return new Map();
    const rows = await db.query<{
      id: string;
      request_id: string;
      kind: ChannelKind;
      closed_at: Date | null;
      last_message_at: Date | null;
      unread: number;
    }>(
      `SELECT c.id, c.request_id, c.kind, c.closed_at,
              (SELECT max(a.created_at) FROM announcements a WHERE a.channel_id = c.id) AS last_message_at,
              (SELECT count(*)::int FROM announcements a
                WHERE a.channel_id = c.id
                  AND (m.last_read_at IS NULL OR a.created_at > m.last_read_at)
                  AND (a.sender_account_id IS NULL OR a.sender_account_id <> $2)) AS unread
         FROM announcement_channels c
         JOIN channel_members m ON m.channel_id = c.id AND m.account_id = $2
        WHERE c.request_id = ANY($1::text[])`,
      [requestIds, accountId],
    );

    const map = new Map<string, ChannelRef[]>();
    for (const row of rows) {
      const list = map.get(row.request_id) ?? [];
      list.push({
        id: row.id,
        kind: row.kind,
        unread: row.unread ?? 0,
        lastMessageAt: iso(row.last_message_at),
        closedAt: iso(row.closed_at),
      });
      map.set(row.request_id, list);
    }
    return map;
  },

  /**
   * Authorises one channel for one account and returns what the conversation
   * header needs. Returns null when the account is not a member — the caller
   * turns that into a 404, so a stranger cannot probe for channel ids.
   */
  async context(channelId: string, accountId: string, role: string): Promise<{
    id: string;
    kind: ChannelKind;
    requestId: string;
    requestTitle: string;
    requestStatus: string;
    recruiterName: string | null;
    instituteName: string | null;
    closedAt: string | null;
    closureRequestedBy: 'RECRUITER' | 'INSTITUTE' | null;
    viewerSide: 'RECRUITER' | 'INSTITUTE' | 'STUDENT';
  } | null> {
    const row = await db.queryOne<{
      id: string;
      kind: ChannelKind;
      request_id: string;
      request_title: string;
      request_status: string;
      recruiter_name: string | null;
      institute_name: string | null;
      closed_at: Date | null;
      closure_requested_by: 'RECRUITER' | 'INSTITUTE' | null;
    }>(
      `SELECT c.id, c.kind, h.id AS request_id, h.title AS request_title, h.status AS request_status,
              rec.company_name AS recruiter_name, i.name AS institute_name,
              c.closed_at, h.closure_requested_by
         FROM announcement_channels c
         JOIN channel_members m ON m.channel_id = c.id AND m.account_id = $2
         JOIN hiring_requests h ON h.id = c.request_id
         JOIN recruiters rec ON rec.id = h.recruiter_id
         JOIN institutes i ON i.id = h.institute_id
        WHERE c.id = $1`,
      [channelId, accountId],
    );
    if (!row) return null;

    const viewerSide: 'RECRUITER' | 'INSTITUTE' | 'STUDENT' =
      role === 'RECRUITER' ? 'RECRUITER' : role === 'INSTITUTE_ADMIN' ? 'INSTITUTE' : 'STUDENT';

    return {
      id: row.id,
      kind: row.kind,
      requestId: row.request_id,
      requestTitle: row.request_title,
      requestStatus: row.request_status,
      recruiterName: row.recruiter_name ?? null,
      instituteName: row.institute_name ?? null,
      closedAt: iso(row.closed_at),
      closureRequestedBy: row.closure_requested_by ?? null,
      viewerSide,
    };
  },

  /** Newest page of a conversation, returned oldest-first for rendering. */
  async messages(channelId: string, before: string | null, limit: number) {
    const rows = await db.query<{
      id: string;
      kind: 'MANUAL' | 'SYSTEM' | 'CLOSURE_REQUEST' | 'CLOSURE_APPROVED' | 'CLOSURE_DECLINED';
      body: string;
      sender_account_id: string | null;
      sender_name: string | null;
      sender_role: string | null;
      created_at: Date;
    }>(
      `SELECT a.id, a.kind, a.body, a.sender_account_id, a.created_at,
              COALESCE(ia.full_name, r.contact_person_name, s.full_name, pa.full_name) AS sender_name,
              acc.role AS sender_role
         FROM announcements a
         LEFT JOIN accounts acc ON acc.id = a.sender_account_id
         LEFT JOIN institute_admins ia ON ia.account_id = acc.id
         LEFT JOIN recruiters r ON r.account_id = acc.id
         LEFT JOIN students s ON s.account_id = acc.id
         LEFT JOIN placenet_admins pa ON pa.account_id = acc.id
        WHERE a.channel_id = $1
          AND ($2::timestamptz IS NULL OR a.created_at < $2::timestamptz)
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $3`,
      [channelId, before, limit],
    );

    return rows
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        body: row.body,
        senderId: row.sender_account_id ?? null,
        senderName: row.sender_name ?? null,
        senderRole: (row.sender_role as never) ?? null,
        createdAt: iso(row.created_at) as string,
      }))
      .reverse();
  },

  async post(
    channelId: string,
    senderId: string | null,
    kind: 'MANUAL' | 'SYSTEM' | 'CLOSURE_REQUEST' | 'CLOSURE_APPROVED' | 'CLOSURE_DECLINED',
    body: string,
  ): Promise<string> {
    const id = newId('ann');
    await db.execute(
      `INSERT INTO announcements (id, channel_id, sender_account_id, kind, body, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, channelId, senderId, kind, body, nowIso()],
    );
    return id;
  },

  /** One message with its author resolved, used to echo a post back to the writer. */
  async messageById(id: string) {
    const row = await db.queryOne<{
      id: string;
      kind: 'MANUAL' | 'SYSTEM' | 'CLOSURE_REQUEST' | 'CLOSURE_APPROVED' | 'CLOSURE_DECLINED';
      body: string;
      sender_account_id: string | null;
      sender_name: string | null;
      sender_role: string | null;
      created_at: Date;
    }>(
      `SELECT a.id, a.kind, a.body, a.sender_account_id, a.created_at,
              COALESCE(ia.full_name, r.contact_person_name, s.full_name, pa.full_name) AS sender_name,
              acc.role AS sender_role
         FROM announcements a
         LEFT JOIN accounts acc ON acc.id = a.sender_account_id
         LEFT JOIN institute_admins ia ON ia.account_id = acc.id
         LEFT JOIN recruiters r ON r.account_id = acc.id
         LEFT JOIN students s ON s.account_id = acc.id
         LEFT JOIN placenet_admins pa ON pa.account_id = acc.id
        WHERE a.id = $1`,
      [id],
    );
    if (!row) return null;
    return {
      id: row.id,
      kind: row.kind,
      body: row.body,
      senderId: row.sender_account_id ?? null,
      senderName: row.sender_name ?? null,
      senderRole: (row.sender_role as never) ?? null,
      createdAt: iso(row.created_at) as string,
    };
  },

  async markRead(channelId: string, accountId: string): Promise<void> {
    await db.execute(
      'UPDATE channel_members SET last_read_at = $3 WHERE channel_id = $1 AND account_id = $2',
      [channelId, accountId, nowIso()],
    );
  },

  /** Unread messages across every channel this account belongs to. */
  async unreadForAccount(accountId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM announcements a
         JOIN channel_members m ON m.channel_id = a.channel_id AND m.account_id = $1
        WHERE (m.last_read_at IS NULL OR a.created_at > m.last_read_at)
          AND (a.sender_account_id IS NULL OR a.sender_account_id <> $1)`,
      [accountId],
    );
    return row?.total ?? 0;
  },

  /** Closes both conversations of a request. They stay readable, then expire. */
  async closeForRequest(requestId: string): Promise<void> {
    await db.execute(
      'UPDATE announcement_channels SET closed_at = $2 WHERE request_id = $1 AND closed_at IS NULL',
      [requestId, nowIso()],
    );
  },

  /** Deletes conversations that have been closed longer than the retention window. */
  async purgeClosed(cutoff: string): Promise<number> {
    return db.execute('DELETE FROM announcement_channels WHERE closed_at IS NOT NULL AND closed_at < $1', [cutoff]);
  },

  /** The institute's student channel, if it has been opened. */
  async studentChannelId(requestId: string): Promise<string | null> {
    const row = await db.queryOne<{ id: string }>(
      "SELECT id FROM announcement_channels WHERE request_id = $1 AND kind = 'INSTITUTE_STUDENTS'",
      [requestId],
    );
    return row?.id ?? null;
  },
};
