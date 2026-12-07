import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { ShortlistEntry, ShortlistStatus } from '@placenet/shared';

interface ShortlistQueryRow {
  student_id: string;
  full_name: string | null;
  roll_number: string | null;
  email: string | null;
  email_notifications: boolean | null;
  deleted: boolean;
  status: 'DRAFT' | 'DISPATCHED';
  shortlisted_at: Date;
  dispatched_at: Date | null;
}

export const shortlistRepository = {
  /**
   * A deleted student keeps the row so the historical recipient count stays
   * right; the name and email are gone, so the page shows "no longer exists".
   */
  async listForRequest(requestId: string, instituteId: string): Promise<ShortlistEntry[]> {
    const rows = await db.query<ShortlistQueryRow>(
      `SELECT sl.student_id, s.full_name, s.roll_number, a.email, a.email_notifications,
              (s.deleted_at IS NOT NULL) AS deleted,
              sl.status, sl.shortlisted_at, sl.dispatched_at
         FROM shortlists sl
         JOIN students s ON s.id = sl.student_id
         LEFT JOIN accounts a ON a.id = s.account_id
        WHERE sl.request_id = $1 AND sl.institute_id = $2
        ORDER BY (s.deleted_at IS NOT NULL) ASC, coalesce(s.full_name, '') ASC`,
      [requestId, instituteId],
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

  /** Replaces the draft selection. Only students of this institute can be added. */
  async replace(requestId: string, instituteId: string, studentIds: string[], adminId: string): Promise<number> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const request = await tx.queryOne<{ status: string }>(
        'SELECT status FROM hiring_requests WHERE id = $1 AND institute_id = $2 FOR UPDATE',
        [requestId, instituteId],
      );
      if (!request) return -1;
      if (request.status !== 'APPROVED') return -2;

      await tx.execute(
        `DELETE FROM shortlists
          WHERE request_id = $1 AND institute_id = $2 AND NOT (student_id = ANY($3::text[]))`,
        [requestId, instituteId, studentIds],
      );

      let linked = 0;
      for (const studentId of studentIds) {
        const row = await tx.queryOne<{ student_id: string }>(
          `INSERT INTO shortlists (id, request_id, student_id, institute_id, status, shortlisted_at, admin_id)
           SELECT $1, $2, s.id, $3, 'DRAFT', $4, $5
             FROM students s
            WHERE s.id = $6 AND s.institute_id = $3 AND s.deleted_at IS NULL
           ON CONFLICT (request_id, student_id) DO NOTHING
           RETURNING student_id`,
          [newId('sht'), requestId, instituteId, now, adminId, studentId],
        );
        if (row) linked += 1;
      }
      return linked;
    });
  },

  /**
   * Marks the selected students as notified. The announcement and the student
   * channel are the service's job; this only owns the rows.
   */
  async dispatch(requestId: string, instituteId: string, studentIds: string[], adminId: string): Promise<number> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const request = await tx.queryOne<{ status: string }>(
        'SELECT status FROM hiring_requests WHERE id = $1 AND institute_id = $2 FOR UPDATE',
        [requestId, instituteId],
      );
      if (!request) return -1;
      if (request.status !== 'APPROVED') return -2;

      await tx.execute(
        `DELETE FROM shortlists
          WHERE request_id = $1 AND institute_id = $2 AND NOT (student_id = ANY($3::text[]))`,
        [requestId, instituteId, studentIds],
      );

      let dispatched = 0;
      for (const studentId of studentIds) {
        // Scoped by institute, so a crafted student id from another institute
        // silently produces no row.
        const row = await tx.queryOne<{ student_id: string }>(
          `INSERT INTO shortlists (id, request_id, student_id, institute_id, status, shortlisted_at, dispatched_at, admin_id)
           SELECT $1, $2, s.id, $3, 'DISPATCHED', $4, $4, $5
             FROM students s
            WHERE s.id = $6 AND s.institute_id = $3 AND s.deleted_at IS NULL
           ON CONFLICT (request_id, student_id) DO UPDATE
             SET status = 'DISPATCHED', dispatched_at = EXCLUDED.dispatched_at
           RETURNING student_id`,
          [newId('sht'), requestId, instituteId, now, adminId, studentId],
        );
        if (row) dispatched += 1;
      }
      return dispatched;
    });
  },

  async countForRequest(requestId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM shortlists WHERE request_id = $1',
      [requestId],
    );
    return row?.total ?? 0;
  },

  async countForStudent(studentId: string, instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM shortlists WHERE student_id = $1 AND institute_id = $2',
      [studentId, instituteId],
    );
    return row?.total ?? 0;
  },

  async countDispatched(requestId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      "SELECT count(*)::int AS total FROM shortlists WHERE request_id = $1 AND status = 'DISPATCHED'",
      [requestId],
    );
    return row?.total ?? 0;
  },

  async statusForStudent(requestId: string, studentId: string): Promise<ShortlistStatus | null> {
    const row = await db.queryOne<{ status: ShortlistStatus }>(
      'SELECT status FROM shortlists WHERE request_id = $1 AND student_id = $2',
      [requestId, studentId],
    );
    return row?.status ?? null;
  },
};
