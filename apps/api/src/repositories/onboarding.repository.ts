import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { HISTORY_PREVIEW_LIMIT } from '@placenet/shared';
import type { OnboardingRequestSummary, OnboardingStatus } from '@placenet/shared';

/**
 * A student does not get an account on sign-up. They file one request per
 * institute, and an administrator approves or rejects it. Until then nothing
 * exists except this row — no account, no session, no email uniqueness.
 */
export interface OnboardingRequestRow {
  id: string;
  instituteId: string;
  fullName: string;
  email: string;
  emailKey: string;
  rollNumber: string;
  rollNumberKey: string;
  passwordHash: string | null;
  status: OnboardingStatus;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

interface OnboardingQueryRow {
  id: string;
  institute_id: string;
  full_name: string;
  email: string;
  email_key: string;
  roll_number: string;
  roll_number_key: string;
  password_hash: string | null;
  status: OnboardingStatus;
  created_at: Date;
  expires_at: Date;
  decided_at: Date | null;
}

const PROJECTION = `id, institute_id, full_name, email, email_key, roll_number, roll_number_key,
  password_hash, status, created_at, expires_at, decided_at`;

const toRow = (row: OnboardingQueryRow): OnboardingRequestRow => ({
  id: row.id,
  instituteId: row.institute_id,
  fullName: row.full_name,
  email: row.email,
  emailKey: row.email_key,
  rollNumber: row.roll_number,
  rollNumberKey: row.roll_number_key,
  passwordHash: row.password_hash ?? null,
  status: row.status,
  createdAt: iso(row.created_at) as string,
  expiresAt: iso(row.expires_at) as string,
  decidedAt: iso(row.decided_at),
});

export const onboardingRepository = {
  /**
   * Creates one open request. `pending_key` is unique, so two simultaneous
   * submissions from the same address cannot both succeed.
   */
  async createPending(input: {
    instituteId: string;
    fullName: string;
    email: string;
    emailKey: string;
    rollNumber: string;
    rollNumberKey: string;
    passwordHash: string;
    expiresAt: string;
  }): Promise<{ id: string; expiresAt: string } | null> {
    const id = newId('onb');
    const now = nowIso();
    const row = await db.queryOne<{ id: string; expires_at: Date }>(
      `INSERT INTO onboarding_requests (id, institute_id, full_name, email, email_key, roll_number,
                                        roll_number_key, password_hash, status, pending_key,
                                        created_at, updated_at, expires_at)
       SELECT $1, i.id, $3, $4, $5, $6, $7, $8, 'PENDING', $9, $10, $10, $11
         FROM institutes i
        WHERE i.id = $2 AND i.active = true AND i.deleted_at IS NULL AND i.deletion_scheduled_at IS NULL
       ON CONFLICT DO NOTHING
       RETURNING id, expires_at`,
      [
        id,
        input.instituteId,
        input.fullName,
        input.email,
        input.emailKey,
        input.rollNumber,
        input.rollNumberKey,
        input.passwordHash,
        `${input.instituteId}:${input.emailKey}`,
        now,
        input.expiresAt,
      ],
    );
    return row ? { id: row.id, expiresAt: iso(row.expires_at) as string } : null;
  },

  /**
   * Every request still waiting, plus only the latest few that were decided.
   * Older decisions are redundant once the student is in the Students list, so
   * they are not shown and not kept.
   */
  async listForInstitute(
    instituteId: string,
    q = '',
    decidedLimit = HISTORY_PREVIEW_LIMIT,
  ): Promise<OnboardingRequestSummary[]> {
    const rows = await db.query<OnboardingQueryRow & { decided_by_name: string | null }>(
      `SELECT id, institute_id, full_name, email, email_key, roll_number, roll_number_key,
              password_hash, status, created_at, expires_at, decided_at, decided_by_name
         FROM (
           (
             SELECT r.id, r.institute_id, r.full_name, r.email, r.email_key, r.roll_number, r.roll_number_key,
                    NULL::text AS password_hash, r.status, r.created_at, r.expires_at, r.decided_at,
                    ia.full_name AS decided_by_name
               FROM onboarding_requests r
               LEFT JOIN institute_admins ia ON ia.account_id = r.decided_by
              WHERE r.institute_id = $1 AND r.status = 'PENDING'
                AND ($2 = '' OR lower(r.full_name) LIKE '%' || lower($2) || '%'
                     OR lower(r.email) LIKE '%' || lower($2) || '%'
                     OR lower(r.roll_number) LIKE '%' || lower($2) || '%')
           )
           UNION ALL
           (
             SELECT r.id, r.institute_id, r.full_name, r.email, r.email_key, r.roll_number, r.roll_number_key,
                    NULL::text AS password_hash, r.status, r.created_at, r.expires_at, r.decided_at,
                    ia.full_name AS decided_by_name
               FROM onboarding_requests r
               LEFT JOIN institute_admins ia ON ia.account_id = r.decided_by
              WHERE r.institute_id = $1 AND r.status <> 'PENDING'
                AND ($2 = '' OR lower(r.full_name) LIKE '%' || lower($2) || '%'
                     OR lower(r.email) LIKE '%' || lower($2) || '%'
                     OR lower(r.roll_number) LIKE '%' || lower($2) || '%')
              ORDER BY r.created_at DESC
              LIMIT $3
           )
         ) rows
        ORDER BY (status = 'PENDING') DESC, created_at DESC`,
      [instituteId, q, decidedLimit],
    );
    return rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      rollNumber: row.roll_number,
      status: row.status,
      createdAt: iso(row.created_at) as string,
      expiresAt: iso(row.expires_at) as string,
      decidedAt: iso(row.decided_at),
      decidedByName: row.decided_by_name ?? null,
    }));
  },

  /**
   * Approves a request and creates the account in the same transaction, so a
   * duplicate email or roll number cannot leave a half-approved request behind.
   */
  async approve(input: {
    instituteId: string;
    requestId: string;
    adminId: string;
  }): Promise<{ request: OnboardingRequestRow; studentId: string } | null> {
    const now = nowIso();
    const studentId = newId('stu');

    return withTransaction(async (tx) => {
      const pending = await tx.queryOne<OnboardingQueryRow>(
        `SELECT ${PROJECTION}
           FROM onboarding_requests
          WHERE id = $1 AND institute_id = $2 AND status = 'PENDING'
          FOR UPDATE`,
        [input.requestId, input.instituteId],
      );
      if (!pending || !pending.password_hash) return null;

      const institute = await tx.queryOne<{ id: string }>(
        'SELECT id FROM institutes WHERE id = $1 AND active = true AND deleted_at IS NULL AND deletion_scheduled_at IS NULL',
        [input.instituteId],
      );
      if (!institute) return null;

      await tx.execute(
        `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                               onboarding_completed_at, created_at, updated_at)
         VALUES ($1, 'STUDENT', $2, NULL, $3, true, NULL, $4, $4)`,
        [studentId, pending.email, pending.password_hash, now],
      );
      await tx.execute(
        `INSERT INTO students (id, account_id, institute_id, full_name, roll_number, roll_number_key,
                               created_at, updated_at)
         VALUES ($1, $1, $2, $3, $4, $5, $6, $6)`,
        [studentId, input.instituteId, pending.full_name, pending.roll_number, pending.roll_number_key, now],
      );

      const decided = await tx.queryOne<OnboardingQueryRow>(
        `UPDATE onboarding_requests
            SET status = 'APPROVED', decided_at = $2, decided_by = $3, updated_at = $2,
                pending_key = NULL, password_hash = NULL
          WHERE id = $1
          RETURNING ${PROJECTION}`,
        [input.requestId, now, input.adminId],
      );

      return decided ? { request: toRow(decided), studentId } : null;
    });
  },

  /** Rejects a request, optionally blocking the address in the same transaction. */
  async reject(input: {
    instituteId: string;
    requestId: string;
    adminId: string;
    note: string | null;
    block: boolean;
  }): Promise<OnboardingRequestRow | null> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const decided = await tx.queryOne<OnboardingQueryRow>(
        `UPDATE onboarding_requests
            SET status = 'REJECTED', decided_at = $2, decided_by = $3, decision_note = $4,
                updated_at = $2, pending_key = NULL, password_hash = NULL
          WHERE id = $1 AND institute_id = $5 AND status = 'PENDING'
          RETURNING ${PROJECTION}`,
        [input.requestId, now, input.adminId, input.note, input.instituteId],
      );
      if (!decided) return null;

      if (input.block) {
        await tx.execute(
          `INSERT INTO email_bans (id, institute_id, email, email_key, reason, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $6)
           ON CONFLICT (institute_id, email_key)
           DO UPDATE SET email = EXCLUDED.email, reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at`,
          [newId('ban'), input.instituteId, decided.email, decided.email_key, input.note, now],
        );
      }

      return toRow(decided);
    });
  },

  async countPending(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      "SELECT count(*)::int AS total FROM onboarding_requests WHERE institute_id = $1 AND status = 'PENDING'",
      [instituteId],
    );
    return row?.total ?? 0;
  },

  async findPending(instituteId: string, id: string): Promise<OnboardingRequestRow | null> {
    const row = await db.queryOne<OnboardingQueryRow>(
      `SELECT ${PROJECTION} FROM onboarding_requests
        WHERE id = $1 AND institute_id = $2 AND status = 'PENDING'`,
      [id, instituteId],
    );
    return row ? toRow(row) : null;
  },

  /** Corrects the number on a request that has not been decided yet. */
  async updateRollNumber(
    instituteId: string,
    id: string,
    rollNumber: string,
    rollNumberKey: string,
  ): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE onboarding_requests
          SET roll_number = $3, roll_number_key = $4, updated_at = $5
        WHERE id = $1 AND institute_id = $2 AND status = 'PENDING'`,
      [id, instituteId, rollNumber, rollNumberKey, nowIso()],
    );
    return changed > 0;
  },

  /**
   * Keeps only the newest decided requests of one institute. Called after every
   * decision, so the table never grows beyond the preview the page shows.
   */
  async pruneDecided(instituteId: string, keep = HISTORY_PREVIEW_LIMIT): Promise<number> {
    return db.execute(
      `DELETE FROM onboarding_requests
        WHERE institute_id = $1 AND status <> 'PENDING'
          AND id NOT IN (
            SELECT id FROM onboarding_requests
             WHERE institute_id = $1 AND status <> 'PENDING'
             ORDER BY created_at DESC
             LIMIT $2
          )`,
      [instituteId, keep],
    );
  },

  /** The "Clear" button: forget every decided request of this institute. */
  async clearDecided(instituteId: string): Promise<number> {
    return db.execute(
      "DELETE FROM onboarding_requests WHERE institute_id = $1 AND status <> 'PENDING'",
      [instituteId],
    );
  },

  /** Housekeeping: the same cap, applied to every institute at once. */
  async pruneDecidedAll(keep = HISTORY_PREVIEW_LIMIT): Promise<number> {
    return db.execute(
      `DELETE FROM onboarding_requests o
        WHERE o.status <> 'PENDING'
          AND o.id NOT IN (
            SELECT id FROM (
              SELECT id, row_number() OVER (PARTITION BY institute_id ORDER BY created_at DESC) AS position
                FROM onboarding_requests
               WHERE status <> 'PENDING'
            ) ranked
            WHERE ranked.position <= $1
          )`,
      [keep],
    );
  },

  /** Marks every request older than its deadline as expired. Never bans. */
  async expireDue(now: string): Promise<OnboardingRequestRow[]> {
    const rows = await db.query<OnboardingQueryRow>(
      `UPDATE onboarding_requests
          SET status = 'EXPIRED', decided_at = $1, updated_at = $1, pending_key = NULL
        WHERE status = 'PENDING' AND expires_at <= $1
        RETURNING ${PROJECTION}`,
      [now],
    );
    return rows.map(toRow);
  },

  async pendingExists(instituteId: string, emailKey: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM onboarding_requests
          WHERE institute_id = $1 AND email_key = $2 AND status = 'PENDING'
       ) AS exists`,
      [instituteId, emailKey],
    );
    return row?.exists ?? false;
  },

  /**
   * A roll number must be free among active students, students awaiting
   * deletion (they may come back) and open requests.
   */
  async rollNumberTaken(instituteId: string, rollNumberKey: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM students WHERE institute_id = $1 AND roll_number_key = $2 AND deleted_at IS NULL
         UNION ALL
         SELECT 1 FROM onboarding_requests
          WHERE institute_id = $1 AND roll_number_key = $2 AND status = 'PENDING'
       ) AS exists`,
      [instituteId, rollNumberKey],
    );
    return row?.exists ?? false;
  },
};
