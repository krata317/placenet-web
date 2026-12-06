import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { AdminInstituteRow, AdminRecruiterRow, AdminStats } from '@placenet/shared';

export const adminRepository = {
  /**
   * Creates the single platform administrator if it does not exist yet. Returns
   * true only when the account was created, so the caller can print the random
   * password exactly once.
   */
  async ensureAdmin(input: { email: string; username: string; passwordHash: string; fullName: string }): Promise<boolean> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const existing = await tx.queryOne<{ total: number }>('SELECT count(*)::int AS total FROM placenet_admins');
      if ((existing?.total ?? 0) > 0) return false;

      const accountId = newId('pad');
      await tx.execute(
        `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                               onboarding_completed_at, created_at, updated_at)
         VALUES ($1, 'PLACENET_ADMIN', $2, $3, $4, true, $5, $5, $5)`,
        [accountId, input.email, input.username, input.passwordHash, now],
      );
      await tx.execute('INSERT INTO placenet_admins (account_id, full_name) VALUES ($1, $2)', [
        accountId,
        input.fullName,
      ]);
      return true;
    });
  },

  async listInstitutes(): Promise<AdminInstituteRow[]> {
    const rows = await db.query<{
      id: string;
      name: string;
      aishe_code: string;
      state: string;
      district: string;
      created_at: Date;
      student_count: number;
    }>(
      `SELECT i.id, i.name, i.aishe_code, i.state, i.district, i.created_at,
              (SELECT count(*)::int FROM students s WHERE s.institute_id = i.id AND s.deleted_at IS NULL) AS student_count
         FROM institutes i
        WHERE i.deleted_at IS NULL
        ORDER BY lower(i.name) ASC`,
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      aisheCode: row.aishe_code,
      state: row.state,
      district: row.district,
      studentCount: row.student_count ?? 0,
      createdAt: iso(row.created_at) as string,
    }));
  },

  async listRecruiters(): Promise<AdminRecruiterRow[]> {
    const rows = await db.query<{
      id: string;
      company_name: string;
      email: string | null;
      username: string | null;
      created_at: Date;
      request_count: number;
    }>(
      `SELECT r.id, r.company_name, a.email, a.username, r.created_at,
              (SELECT count(*)::int FROM hiring_requests h WHERE h.recruiter_id = r.id) AS request_count
         FROM recruiters r
         LEFT JOIN accounts a ON a.id = r.account_id
        WHERE r.deleted_at IS NULL
        ORDER BY lower(r.company_name) ASC`,
    );
    return rows.map((row) => ({
      id: row.id,
      companyName: row.company_name ?? '',
      email: row.email ?? '',
      username: row.username ?? null,
      requestCount: row.request_count ?? 0,
      createdAt: iso(row.created_at) as string,
    }));
  },

  async stats(): Promise<AdminStats> {
    const row = await db.queryOne<{
      institutes: number;
      students: number;
      recruiters: number;
      pending_requests: number;
    }>(
      `SELECT (SELECT count(*)::int FROM institutes WHERE deleted_at IS NULL) AS institutes,
              (SELECT count(*)::int FROM students WHERE deleted_at IS NULL) AS students,
              (SELECT count(*)::int FROM recruiters WHERE deleted_at IS NULL) AS recruiters,
              (SELECT count(*)::int FROM registration_requests WHERE status = 'PENDING') AS pending_requests`,
    );
    return {
      institutes: row?.institutes ?? 0,
      students: row?.students ?? 0,
      recruiters: row?.recruiters ?? 0,
      pendingRequests: row?.pending_requests ?? 0,
    };
  },
};
