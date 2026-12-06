import { db, withTransaction, type Db } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { invalidateEvaluation } from '../lib/evaluationCache';
import type { DeletionSource } from '@placenet/shared';

/**
 * Scheduled deletion.
 *
 * Scheduling hides an account without touching its data: every query that
 * powers a workspace filters on `deletion_scheduled_at IS NULL`, and sign-in
 * deliberately does not. Finalising anonymises the row and removes the account
 * (so the email can be used again) while keeping the history that points at it.
 */

export type DeletionKind = 'STUDENT' | 'RECRUITER' | 'INSTITUTE' | 'INSTITUTE_ADMIN';

/** Statuses that still expect a decision. An APPROVED request is already settled. */
const OPEN_REQUEST_STATUSES = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED'];

/**
 * Closes requests that can never be decided once the other party is gone, so
 * they stop occupying the "awaiting review" queue. Recorded as a normal
 * rejection with a SYSTEM actor, which keeps the history honest.
 */
async function closeOpenRequests(
  tx: Db,
  owner: { column: 'recruiter_id' | 'institute_id'; value: string },
  note: string,
): Promise<void> {
  const now = nowIso();
  const open = await tx.query<{ id: string; status: string }>(
    `SELECT id, status FROM hiring_requests
      WHERE ${owner.column} = $1 AND status = ANY($2::text[])
      FOR UPDATE`,
    [owner.value, OPEN_REQUEST_STATUSES],
  );

  for (const request of open) {
    await tx.execute(
      `UPDATE hiring_requests
          SET status = 'REJECTED', review_note = $2, reviewed_at = $3, updated_at = $3
        WHERE id = $1`,
      [request.id, note, now],
    );
    await tx.execute(
      `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
       VALUES ($1, $2, 'REQUEST_REJECTED', $3, 'REJECTED', $4, 'SYSTEM', NULL, $5)`,
      [newId('rev'), request.id, request.status, note, now],
    );
    await tx.execute("UPDATE job_roles SET status = 'REJECTED', updated_at = $2 WHERE request_id = $1", [
      request.id,
      now,
    ]);
  }
}

/** Removes the sessions, reset tokens and pending registrations of accounts that no longer exist. */
async function purgeCredentials(tx: Db, accountIds: string[], emails: string[]): Promise<void> {
  if (accountIds.length > 0) {
    await tx.execute('DELETE FROM sessions WHERE user_id = ANY($1::text[])', [accountIds]);
    await tx.execute('DELETE FROM password_resets WHERE account_id = ANY($1::text[])', [accountIds]);
  }
  if (emails.length > 0) {
    await tx.execute('DELETE FROM pending_registrations WHERE email = ANY($1::text[])', [emails]);
  }
}

/** Deletes the academic children of the given students. */
async function clearStudentRecords(tx: Db, studentIds: string[]): Promise<void> {
  if (studentIds.length === 0) return;
  await tx.execute('DELETE FROM educations WHERE student_id = ANY($1::text[])', [studentIds]);
  await tx.execute('DELETE FROM experiences WHERE student_id = ANY($1::text[])', [studentIds]);
  await tx.execute('DELETE FROM student_skills WHERE student_id = ANY($1::text[])', [studentIds]);
  // The notification half of a shortlist goes with the student; the row itself
  // stays so the institute's recipient count remains accurate.
  await tx.execute(
    `UPDATE shortlists
        SET notification_title = NULL, notification_message = NULL, notification_created_at = NULL,
            notification_read_at = NULL, notification_sent_by = NULL
      WHERE student_id = ANY($1::text[])`,
    [studentIds],
  );
}

async function anonymiseStudents(tx: Db, studentIds: string[], now: string): Promise<void> {
  if (studentIds.length === 0) return;
  await tx.execute(
    `UPDATE students
        SET full_name = NULL, roll_number = NULL, roll_number_key = NULL, date_of_birth = NULL, gender = NULL,
            phone = NULL, city = NULL, state = NULL, linkedin = NULL, github = NULL, portfolio = NULL,
            resume_url = NULL, deleted_at = $2, updated_at = $2
      WHERE id = ANY($1::text[])`,
    [studentIds, now],
  );
}

export interface DueDeletionRow {
  id: string;
  kind: DeletionKind;
  source: DeletionSource | null;
  instituteId: string | null;
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  name: string | null;
  deletionScheduledAt: string | null;
}

export const deletionRepository = {
  // ---------------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------------

  async scheduleStudent(input: {
    studentId: string;
    instituteId: string;
    scheduledAt: string;
    source: DeletionSource;
    requestedBy: string | null;
  }): Promise<boolean> {
    invalidateEvaluation(input.instituteId);
    const now = nowIso();
    const changed = await db.execute(
      `UPDATE accounts a
          SET deletion_scheduled_at = $3, deletion_source = $4, deletion_requested_at = $5,
              deletion_requested_by = $6, updated_at = $5
         FROM students s
        WHERE s.account_id = a.id AND s.id = $1 AND s.institute_id = $2 AND s.deleted_at IS NULL`,
      [input.studentId, input.instituteId, input.scheduledAt, input.source, now, input.requestedBy],
    );
    return changed > 0;
  },

  async scheduleRecruiter(recruiterId: string, scheduledAt: string): Promise<boolean> {
    const now = nowIso();
    const changed = await db.execute(
      `UPDATE accounts a
          SET deletion_scheduled_at = $2, deletion_source = 'SELF', deletion_requested_at = $3, updated_at = $3
         FROM recruiters r
        WHERE r.account_id = a.id AND r.id = $1 AND r.deleted_at IS NULL`,
      [recruiterId, scheduledAt, now],
    );
    return changed > 0;
  },

  /**
   * Closing an institute freezes everything inside it: the institute, its
   * administrators and every student. Requests addressed to it become read-only
   * automatically, because every workspace query filters on the institute.
   */
  async scheduleInstitute(instituteId: string, scheduledAt: string, requestedBy: string | null): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const found = await tx.queryOne<{ id: string }>(
        'SELECT id FROM institutes WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
        [instituteId],
      );
      if (!found) return false;

      await tx.execute(
        `UPDATE institutes
            SET deletion_scheduled_at = $2, deletion_source = 'SELF', deletion_requested_at = $3,
                deletion_requested_by = $4, updated_at = $3
          WHERE id = $1`,
        [instituteId, scheduledAt, now, requestedBy],
      );

      const admins = await tx.query<{ id: string }>(
        `UPDATE accounts a
            SET deletion_scheduled_at = $2, deletion_source = 'SELF', deletion_requested_at = $3, updated_at = $3
           FROM institute_admins ia
          WHERE ia.account_id = a.id AND ia.institute_id = $1
          RETURNING a.id`,
        [instituteId, scheduledAt, now],
      );
      // Every administrator is signed out, not just the one who asked.
      await purgeSessions(tx, admins.map((row) => row.id));

      const students = await tx.query<{ account_id: string | null }>(
        `UPDATE accounts a
            SET deletion_scheduled_at = $2, deletion_source = 'INSTITUTE_CLOSED',
                deletion_requested_at = $3, updated_at = $3
           FROM students s
          WHERE s.account_id = a.id AND s.institute_id = $1 AND s.deleted_at IS NULL
          RETURNING a.id AS account_id`,
        [instituteId, scheduledAt, now],
      );
      await purgeSessions(tx, students.map((row) => row.account_id).filter((id): id is string => Boolean(id)));

      return true;
    });
  },

  // ---------------------------------------------------------------------------
  // Restoring
  // ---------------------------------------------------------------------------

  async restoreStudent(studentId: string, instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const changed = await db.execute(
      `UPDATE accounts a
          SET deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
              deletion_requested_by = NULL, updated_at = $3
         FROM students s
        WHERE s.account_id = a.id AND s.id = $1 AND s.institute_id = $2 AND a.deletion_scheduled_at IS NOT NULL`,
      [studentId, instituteId, nowIso()],
    );
    return changed > 0;
  },

  async restoreRecruiter(recruiterId: string): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE accounts a
          SET deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
              deletion_requested_by = NULL, updated_at = $2
         FROM recruiters r
        WHERE r.account_id = a.id AND r.id = $1 AND a.deletion_scheduled_at IS NOT NULL`,
      [recruiterId, nowIso()],
    );
    return changed > 0;
  },

  /** Restores the institute, its administrators, and the students it took with it. */
  async restoreInstitute(instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    return withTransaction(async (tx) => {
      const found = await tx.queryOne<{ id: string }>(
        'SELECT id FROM institutes WHERE id = $1 AND deletion_scheduled_at IS NOT NULL',
        [instituteId],
      );
      if (!found) return false;

      const now = nowIso();
      await tx.execute(
        `UPDATE institutes
            SET deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
                deletion_requested_by = NULL, updated_at = $2
          WHERE id = $1`,
        [instituteId, now],
      );
      await tx.execute(
        `UPDATE accounts a
            SET deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
                deletion_requested_by = NULL, updated_at = $2
           FROM institute_admins ia
          WHERE ia.account_id = a.id AND ia.institute_id = $1`,
        [instituteId, now],
      );
      // Only the students suspended *because the institute closed*. A student
      // the institute removed individually stays scheduled.
      await tx.execute(
        `UPDATE accounts a
            SET deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
                deletion_requested_by = NULL, updated_at = $2
           FROM students s
          WHERE s.account_id = a.id AND s.institute_id = $1
            AND a.deletion_source = 'INSTITUTE_CLOSED'`,
        [instituteId, now],
      );
      return true;
    });
  },

  // ---------------------------------------------------------------------------
  // Finalisation
  // ---------------------------------------------------------------------------

  async findDue(now: string): Promise<DueDeletionRow[]> {
    const rows = await db.query<{
      id: string;
      kind: DeletionKind;
      source: DeletionSource | null;
      institute_id: string | null;
      email: string | null;
      full_name: string | null;
      company_name: string | null;
      name: string | null;
      deletion_scheduled_at: Date;
    }>(
      `SELECT a.id, a.role AS kind, a.deletion_source AS source,
              COALESCE(ia.institute_id, s.institute_id) AS institute_id,
              a.email, COALESCE(ia.full_name, s.full_name, pa.full_name) AS full_name,
              r.company_name, NULL::text AS name, a.deletion_scheduled_at
         FROM accounts a
         LEFT JOIN institute_admins ia ON ia.account_id = a.id
         LEFT JOIN placenet_admins pa ON pa.account_id = a.id
         LEFT JOIN students s ON s.account_id = a.id
         LEFT JOIN recruiters r ON r.account_id = a.id
        WHERE a.deletion_scheduled_at IS NOT NULL AND a.deletion_scheduled_at <= $1
       UNION ALL
       SELECT i.id, 'INSTITUTE' AS kind, i.deletion_source, i.id, NULL, NULL, NULL, i.name, i.deletion_scheduled_at
         FROM institutes i
        WHERE i.deletion_scheduled_at IS NOT NULL AND i.deletion_scheduled_at <= $1
        ORDER BY deletion_scheduled_at ASC
        LIMIT 100`,
      [now],
    );

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      source: row.source ?? null,
      instituteId: row.institute_id ?? null,
      email: row.email ?? null,
      fullName: row.full_name ?? null,
      companyName: row.company_name ?? null,
      name: row.name ?? null,
      deletionScheduledAt: iso(row.deletion_scheduled_at),
    }));
  },

  async listPendingAdmins(instituteId: string): Promise<{ id: string; email: string }[]> {
    return db.query<{ id: string; email: string }>(
      `SELECT a.id, a.email
         FROM accounts a
         JOIN institute_admins ia ON ia.account_id = a.id
        WHERE ia.institute_id = $1 AND a.deletion_scheduled_at IS NOT NULL`,
      [instituteId],
    );
  },

  async finaliseStudent(studentId: string, instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const student = await tx.queryOne<{ account_id: string | null; email: string | null }>(
        `SELECT s.account_id, a.email
           FROM students s
           LEFT JOIN accounts a ON a.id = s.account_id
          WHERE s.id = $1 AND s.institute_id = $2 AND s.deleted_at IS NULL
            AND (a.deletion_scheduled_at IS NOT NULL OR a.id IS NULL)
          FOR UPDATE OF s`,
        [studentId, instituteId],
      );
      if (!student) return false;

      await clearStudentRecords(tx, [studentId]);
      await anonymiseStudents(tx, [studentId], now);

      if (student.account_id) {
        await tx.execute('DELETE FROM accounts WHERE id = $1', [student.account_id]);
      }
      await purgeCredentials(tx, student.account_id ? [student.account_id] : [], student.email ? [student.email] : []);
      return true;
    });
  },

  async finaliseRecruiter(recruiterId: string): Promise<boolean> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const recruiter = await tx.queryOne<{ account_id: string | null; email: string | null }>(
        `SELECT r.account_id, a.email
           FROM recruiters r
           LEFT JOIN accounts a ON a.id = r.account_id
          WHERE r.id = $1 AND r.deleted_at IS NULL
            AND (a.deletion_scheduled_at IS NOT NULL OR a.id IS NULL)
          FOR UPDATE OF r`,
        [recruiterId],
      );
      if (!recruiter) return false;

      await closeOpenRequests(
        tx,
        { column: 'recruiter_id', value: recruiterId },
        "Closed automatically because the recruiter's account was deleted.",
      );

      await tx.execute(
        `UPDATE recruiters
            SET company_name = NULL, company_name_key = NULL, website = NULL, contact_person_name = NULL,
                contact_phone = NULL, description = NULL, deleted_at = $2, updated_at = $2
          WHERE id = $1`,
        [recruiterId, now],
      );

      if (recruiter.account_id) {
        await tx.execute('DELETE FROM accounts WHERE id = $1', [recruiter.account_id]);
      }
      await purgeCredentials(tx, recruiter.account_id ? [recruiter.account_id] : [], recruiter.email ? [recruiter.email] : []);
      return true;
    });
  },

  async finaliseInstitute(instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const institute = await tx.queryOne<{ id: string }>(
        'SELECT id FROM institutes WHERE id = $1 AND deleted_at IS NULL AND deletion_scheduled_at IS NOT NULL FOR UPDATE',
        [instituteId],
      );
      if (!institute) return false;

      await closeOpenRequests(
        tx,
        { column: 'institute_id', value: instituteId },
        "Closed automatically because the institute's account was deleted.",
      );

      const students = await tx.query<{ id: string; account_id: string | null; email: string | null }>(
        `SELECT s.id, s.account_id, a.email
           FROM students s
           LEFT JOIN accounts a ON a.id = s.account_id
          WHERE s.institute_id = $1 AND s.deleted_at IS NULL`,
        [instituteId],
      );
      const studentIds = students.map((row) => row.id);
      await clearStudentRecords(tx, studentIds);
      await anonymiseStudents(tx, studentIds, now);

      const admins = await tx.query<{ id: string; email: string }>(
        `SELECT a.id, a.email
           FROM accounts a
           JOIN institute_admins ia ON ia.account_id = a.id
          WHERE ia.institute_id = $1`,
        [instituteId],
      );

      const accountIds = [...admins.map((row) => row.id), ...students.map((row) => row.account_id).filter((id): id is string => Boolean(id))];
      const emails = [...admins.map((row) => row.email), ...students.map((row) => row.email).filter((email): email is string => Boolean(email))];

      // Administrator accounts have no historical value: remove them outright.
      await tx.execute('DELETE FROM accounts WHERE id = ANY($1::text[])', [accountIds]);

      // The shortlist rows are the notifications; with the institute gone there
      // is nobody left to read them.
      await tx.execute('DELETE FROM shortlists WHERE institute_id = $1', [instituteId]);
      // The skill catalogue is institute configuration, so it goes too. Historical
      // roles keep their criteria JSON; the skill ids simply stop resolving.
      await tx.execute('DELETE FROM skills WHERE institute_id = $1', [instituteId]);

      await tx.execute(
        `UPDATE institutes
            SET name = NULL, aishe_code = NULL, state = NULL, district = NULL, website = NULL,
                contact_email = NULL, contact_phone = NULL, active = false,
                deletion_scheduled_at = NULL, deletion_source = NULL, deletion_requested_at = NULL,
                deletion_requested_by = NULL, deleted_at = $2, updated_at = $2
          WHERE id = $1`,
        [instituteId, now],
      );

      await purgeCredentials(tx, accountIds, emails);
      return true;
    });
  },
};

async function purgeSessions(tx: Db, accountIds: string[]): Promise<void> {
  if (accountIds.length === 0) return;
  await tx.execute('DELETE FROM sessions WHERE user_id = ANY($1::text[])', [accountIds]);
}
