import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { conflict, notFound } from '../lib/errors';
import type { DispatchSummary, NotificationRecord, ShortlistEntry } from '@placenet/shared';

interface ShortlistQueryRow {
  shortlist_id: string;
  student_id: string;
  full_name: string | null;
  roll_number: string | null;
  email: string | null;
  email_notifications: boolean | null;
  deleted: boolean;
  status: 'DRAFT' | 'DISPATCHED';
  shortlisted_at: Date;
  dispatched_at: Date | null;
  notification_read_at: Date | null;
}

export const shortlistRepository = {
  async listForRole(roleId: string, instituteId: string): Promise<ShortlistEntry[]> {
    const rows = await db.query<ShortlistQueryRow>(
      // A deleted student keeps the row so the historical recipient count stays
      // right; the name and email are gone, so the page shows "no longer exists".
      `SELECT sl.id AS shortlist_id, sl.student_id, s.full_name, s.roll_number, a.email, a.email_notifications,
              (s.deleted_at IS NOT NULL) AS deleted,
              sl.status, sl.shortlisted_at, sl.dispatched_at, sl.notification_read_at
         FROM shortlists sl
         JOIN students s ON s.id = sl.student_id
         LEFT JOIN accounts a ON a.id = s.account_id
        WHERE sl.role_id = $1 AND sl.institute_id = $2
        ORDER BY (s.deleted_at IS NOT NULL) ASC, coalesce(s.full_name, '') ASC`,
      [roleId, instituteId],
    );

    return rows.map((row) => ({
      studentId: row.student_id,
      fullName: row.full_name ?? null,
      rollNumber: row.roll_number ?? null,
      email: row.email ?? null,
      emailNotifications: row.email_notifications !== false,
      deleted: Boolean(row.deleted),
      status: row.status,
      shortlistedAt: iso(row.shortlisted_at) as string,
      dispatchedAt: iso(row.dispatched_at),
      notificationId: row.dispatched_at ? row.shortlist_id : null,
      readAt: iso(row.notification_read_at),
    }));
  },

  /** Ids of shortlisted students of this institute whose account was deleted. */
  async findDeletedStudentIds(studentIds: string[], instituteId: string): Promise<string[]> {
    if (studentIds.length === 0) return [];
    const rows = await db.query<{ id: string }>(
      'SELECT id FROM students WHERE id = ANY($1::text[]) AND institute_id = $2 AND deleted_at IS NOT NULL',
      [studentIds, instituteId],
    );
    return rows.map((row) => row.id);
  },

  async replaceShortlist(roleId: string, instituteId: string, studentIds: string[], adminId: string): Promise<number> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const role = await tx.queryOne<{ shortlist_status: string }>(
        'SELECT shortlist_status FROM job_roles WHERE id = $1 AND institute_id = $2 FOR UPDATE',
        [roleId, instituteId],
      );
      if (!role) throw notFound("We couldn't find that role.");
      if (role.shortlist_status === 'DISPATCHED') {
        throw conflict('This role has already been dispatched. The shortlist is locked.');
      }

      await tx.execute(
        `DELETE FROM shortlists
          WHERE role_id = $1 AND institute_id = $2 AND NOT (student_id = ANY($3::text[]))`,
        [roleId, instituteId, studentIds],
      );

      let linked = 0;
      for (const studentId of studentIds) {
        const inserted = await tx.queryOne<{ student_id: string }>(
          `INSERT INTO shortlists (id, role_id, student_id, institute_id, status, shortlisted_at, admin_id)
           SELECT $1, $2, s.id, $3, 'DRAFT', $4, $5
             FROM students s
            WHERE s.id = $6 AND s.institute_id = $3 AND s.deleted_at IS NULL
           ON CONFLICT (role_id, student_id) DO UPDATE SET status = 'DRAFT'
           RETURNING student_id`,
          [newId('sht'), roleId, instituteId, now, adminId, studentId],
        );
        if (inserted) linked += 1;
      }

      await tx.execute('UPDATE job_roles SET shortlist_status = $2 WHERE id = $1', [
        roleId,
        linked === 0 ? 'NONE' : 'DRAFT',
      ]);

      return linked;
    });
  },

  async dispatch(input: {
    roleId: string;
    instituteId: string;
    studentIds: string[];
    adminId: string;
    title: string;
    message: string;
  }): Promise<{ dispatched: number; recruiterName: string; roleTitle: string; requestId: string; instituteName: string }> {
    const now = nowIso();

    return withTransaction(async (tx) => {
      const context = await tx.queryOne<{
        role_title: string;
        registration_url: string;
        shortlist_status: string;
        request_id: string;
        request_status: string;
        recruiter_name: string | null;
        institute_name: string | null;
      }>(
        `SELECT j.title AS role_title, j.registration_url, j.shortlist_status,
                h.id AS request_id, h.status AS request_status,
                rec.company_name AS recruiter_name, i.name AS institute_name
           FROM job_roles j
           JOIN hiring_requests h ON h.id = j.request_id
           JOIN recruiters rec ON rec.id = h.recruiter_id
           JOIN institutes i ON i.id = h.institute_id
          WHERE j.id = $1 AND j.institute_id = $2
          FOR UPDATE OF j`,
        [input.roleId, input.instituteId],
      );

      if (!context) throw notFound("We couldn't find that role.");
      if (context.request_status !== 'APPROVED') {
        throw conflict('Only approved hiring requests can be dispatched');
      }
      if (context.shortlist_status === 'DISPATCHED') {
        throw conflict('This role has already been dispatched. Notifications were not sent again.');
      }

      // The service rejects a deleted recruiter before this runs, so these are
      // normally present; the fallbacks only cover a deletion racing the dispatch.
      const recruiterName = context.recruiter_name ?? 'the recruiter';
      const roleTitle = context.role_title;
      const requestId = context.request_id;
      const instituteName = context.institute_name ?? 'your institute';

      await tx.execute(
        `DELETE FROM shortlists
          WHERE role_id = $1 AND institute_id = $2 AND NOT (student_id = ANY($3::text[]))`,
        [input.roleId, input.instituteId, input.studentIds],
      );

      let dispatched = 0;
      for (const studentId of input.studentIds) {
        // Scoped by institute, so a crafted student id from another institute
        // silently produces no row and no notification.
        const row = await tx.queryOne<{ student_id: string }>(
          `INSERT INTO shortlists (id, role_id, student_id, institute_id, status, shortlisted_at, dispatched_at,
                                   admin_id, notification_title, notification_message, notification_created_at,
                                   notification_read_at, notification_sent_by)
           SELECT $1, $2, s.id, $3, 'DISPATCHED', $4, $4, $5, $6, $7, $4, NULL, $5
             FROM students s
            WHERE s.id = $8 AND s.institute_id = $3 AND s.deleted_at IS NULL
           ON CONFLICT (role_id, student_id) DO UPDATE
             SET status = 'DISPATCHED', dispatched_at = EXCLUDED.dispatched_at,
                 notification_title = EXCLUDED.notification_title,
                 notification_message = EXCLUDED.notification_message,
                 notification_created_at = EXCLUDED.notification_created_at,
                 notification_read_at = NULL,
                 notification_sent_by = EXCLUDED.notification_sent_by
           RETURNING student_id`,
          [
            newId('sht'),
            input.roleId,
            input.instituteId,
            now,
            input.adminId,
            input.title,
            input.message,
            studentId,
          ],
        );
        if (row) dispatched += 1;
      }

      await tx.execute(
        `UPDATE job_roles SET shortlist_status = 'DISPATCHED', dispatched_at = $2, updated_at = $2 WHERE id = $1`,
        [input.roleId, now],
      );

      return { dispatched, recruiterName, roleTitle, requestId, instituteName };
    });
  },

  async listForStudent(
    studentId: string,
    instituteId: string,
    page: number,
    pageSize: number,
    unreadOnly = false,
  ): Promise<NotificationRecord[]> {
    const skip = (page - 1) * pageSize;
    const rows = await db.query<{
      id: string;
      title: string | null;
      message: string | null;
      recruiter_name: string | null;
      role_title: string;
      registration_url: string;
      created_at: Date | null;
      read_at: Date | null;
      role_id: string;
      request_id: string;
    }>(
      `SELECT sl.id, sl.notification_title AS title, sl.notification_message AS message,
              rec.company_name AS recruiter_name, j.title AS role_title, j.registration_url,
              sl.notification_created_at AS created_at, sl.notification_read_at AS read_at,
              j.id AS role_id, h.id AS request_id
         FROM shortlists sl
         JOIN job_roles j ON j.id = sl.role_id
         JOIN hiring_requests h ON h.id = j.request_id
         JOIN recruiters rec ON rec.id = h.recruiter_id
        WHERE sl.student_id = $1 AND sl.institute_id = $2
          AND sl.notification_created_at IS NOT NULL
          AND ($3 = false OR sl.notification_read_at IS NULL)
        ORDER BY sl.notification_created_at DESC
        LIMIT $4 OFFSET $5`,
      [studentId, instituteId, unreadOnly, pageSize, skip],
    );

    return rows.map((row) => ({
      id: row.id,
      type: 'SHORTLIST',
      title: row.title ?? '',
      message: row.message ?? '',
      recruiterName: row.recruiter_name ?? '',
      roleTitle: row.role_title,
      registrationUrl: row.registration_url,
      createdAt: iso(row.created_at) as string,
      readAt: iso(row.read_at),
      roleId: row.role_id,
      requestId: row.request_id,
    }));
  },

  async recentForStudent(studentId: string, instituteId: string, limit: number): Promise<NotificationRecord[]> {
    return this.listForStudent(studentId, instituteId, 1, limit);
  },

  async countForStudent(studentId: string, instituteId: string, unreadOnly = false): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM shortlists
        WHERE student_id = $1 AND institute_id = $2
          AND notification_created_at IS NOT NULL
          AND ($3 = false OR notification_read_at IS NULL)`,
      [studentId, instituteId, unreadOnly],
    );
    return row?.total ?? 0;
  },

  async countUnread(studentId: string, instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM shortlists
        WHERE student_id = $1 AND institute_id = $2
          AND notification_created_at IS NOT NULL AND notification_read_at IS NULL`,
      [studentId, instituteId],
    );
    return row?.total ?? 0;
  },

  async markRead(studentId: string, instituteId: string, notificationId: string): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE shortlists
          SET notification_read_at = COALESCE(notification_read_at, $4)
        WHERE id = $1 AND student_id = $2 AND institute_id = $3`,
      [notificationId, studentId, instituteId, nowIso()],
    );
    return changed > 0;
  },

  async listDispatches(instituteId: string): Promise<DispatchSummary[]> {
    const rows = await db.query<{
      role_id: string;
      role_title: string;
      request_id: string;
      request_title: string;
      recruiter_name: string | null;
      dispatched_at: Date | null;
      recipient_count: number;
      read_count: number;
    }>(
      // The recruiter name comes back null for a deleted account, and the page
      // shows the "no longer exists" notice instead.
      `SELECT j.id AS role_id, j.title AS role_title, h.id AS request_id, h.title AS request_title,
              rec.company_name AS recruiter_name, j.dispatched_at,
              count(sl.student_id)::int AS recipient_count,
              count(sl.notification_read_at)::int AS read_count
         FROM job_roles j
         JOIN hiring_requests h ON h.id = j.request_id
         JOIN recruiters rec ON rec.id = h.recruiter_id
         LEFT JOIN shortlists sl ON sl.role_id = j.id
        WHERE j.institute_id = $1 AND j.shortlist_status = 'DISPATCHED'
        GROUP BY j.id, j.title, h.id, h.title, rec.company_name, j.dispatched_at
        ORDER BY j.dispatched_at DESC`,
      [instituteId],
    );

    return rows.map((row) => ({
      roleId: row.role_id,
      roleTitle: row.role_title,
      requestId: row.request_id,
      requestTitle: row.request_title,
      recruiterName: row.recruiter_name ?? '',
      dispatchedAt: iso(row.dispatched_at),
      recipientCount: row.recipient_count ?? 0,
      readCount: row.read_count ?? 0,
    }));
  },

  async countDispatchedRoles(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      "SELECT count(*)::int AS total FROM job_roles WHERE institute_id = $1 AND shortlist_status = 'DISPATCHED'",
      [instituteId],
    );
    return row?.total ?? 0;
  },

  async countNotifications(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM shortlists WHERE institute_id = $1 AND notification_created_at IS NOT NULL',
      [instituteId],
    );
    return row?.total ?? 0;
  },
};
