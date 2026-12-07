import { db } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';

/**
 * A placement cell can bar a student from shortlists for a period. One row per
 * student; a row whose date has passed is treated as absent by every query, so
 * an expired blacklist needs no cleanup.
 */
export interface BlacklistRow {
  studentId: string;
  instituteId: string;
  /** `YYYY-MM-DD`, inclusive: the student is barred through this date. */
  until: string;
  reason: string | null;
  createdByName: string | null;
  createdAt: string;
}

interface BlacklistQueryRow {
  student_id: string;
  institute_id: string;
  until_date: string;
  reason: string | null;
  created_by_name: string | null;
  created_at: Date;
}

const SELECT = `
  SELECT b.student_id, b.institute_id, b.until_date::text AS until_date, b.reason,
         ia.full_name AS created_by_name, b.created_at
    FROM student_blacklists b
    LEFT JOIN institute_admins ia ON ia.account_id = b.created_by
`;

const toRow = (row: BlacklistQueryRow): BlacklistRow => ({
  studentId: row.student_id,
  instituteId: row.institute_id,
  until: row.until_date,
  reason: row.reason ?? null,
  createdByName: row.created_by_name ?? null,
  createdAt: iso(row.created_at) as string,
});

export const blacklistRepository = {
  /** The blacklist in force for one student, scoped to the institute. */
  async findActive(studentId: string, instituteId: string): Promise<BlacklistRow | null> {
    const row = await db.queryOne<BlacklistQueryRow>(
      `${SELECT} WHERE b.student_id = $1 AND b.institute_id = $2 AND b.until_date >= CURRENT_DATE`,
      [studentId, instituteId],
    );
    return row ? toRow(row) : null;
  },

  /**
   * Creates or extends a blacklist. The insert selects from `students`, so a
   * crafted id from another institute simply writes nothing.
   */
  async upsert(input: {
    studentId: string;
    instituteId: string;
    /** An explicit end date, or a number of days from today. Exactly one. */
    until: string | null;
    days: number | null;
    reason: string | null;
    adminId: string;
  }): Promise<BlacklistRow | null> {
    const now = nowIso();
    // The end date is computed by the database, so "14 days" means 14 days in
    // the same calendar the rest of the queries use.
    const row = await db.queryOne<{ student_id: string }>(
      `INSERT INTO student_blacklists (id, student_id, institute_id, until_date, reason, created_by,
                                       created_at, updated_at)
       SELECT $1, s.id, $2, COALESCE($3::date, CURRENT_DATE + $4::int), $5, $6, $7, $7
         FROM students s
        WHERE s.id = $8 AND s.institute_id = $2 AND s.deleted_at IS NULL
       ON CONFLICT (student_id) DO UPDATE
         SET until_date = EXCLUDED.until_date, reason = EXCLUDED.reason,
             created_by = EXCLUDED.created_by, updated_at = EXCLUDED.updated_at
       RETURNING student_id`,
      [newId('blk'), input.instituteId, input.until, input.days, input.reason, input.adminId, now, input.studentId],
    );
    if (!row) return null;
    return this.findActive(input.studentId, input.instituteId);
  },

  async remove(studentId: string, instituteId: string): Promise<boolean> {
    const changed = await db.execute(
      'DELETE FROM student_blacklists WHERE student_id = $1 AND institute_id = $2',
      [studentId, instituteId],
    );
    return changed > 0;
  },

  /** Active blacklists of one institute, keyed by student id. */
  async activeForInstitute(instituteId: string): Promise<Map<string, string>> {
    const rows = await db.query<{ student_id: string; until_date: string }>(
      `SELECT student_id, until_date::text AS until_date
         FROM student_blacklists
        WHERE institute_id = $1 AND until_date >= CURRENT_DATE`,
      [instituteId],
    );
    return new Map(rows.map((row) => [row.student_id, row.until_date]));
  },
};
