import { db, withTransaction } from '../db/pool';
import { iso, numOrNull } from '../lib/rows';
import { nowIso } from '../lib/ids';
import type { DeletionSource, Role } from '@placenet/shared';

export interface AccountRow {
  id: string;
  kind: Role;
  email: string;
  username: string | null;
  passwordHash: string;
  displayName: string;
  emailNotifications: boolean;
  twoFactorEnabled: boolean;
  instituteId: string | null;
  instituteName: string | null;
  instituteAisheCode: string | null;
  instituteState: string | null;
  instituteDistrict: string | null;
  instituteScoreType: string | null;
  instituteScoreScale: number | null;
  /** Null until the account completes the one-time setup after approval. */
  onboardingCompletedAt: string | null;
  /** Set while the account is scheduled for deletion; null otherwise. */
  deletionScheduledAt: string | null;
  deletionSource: DeletionSource | null;
}

interface AccountQueryRow {
  id: string;
  role: Role;
  email: string;
  username: string | null;
  password_hash: string;
  display_name: string | null;
  email_notifications: boolean;
  two_factor_enabled: boolean;
  onboarding_completed_at: Date | null;
  deletion_scheduled_at: Date | null;
  deletion_source: DeletionSource | null;
  own_institute_id: string | null;
  institute_id: string | null;
  institute_name: string | null;
  institute_aishe_code: string | null;
  institute_state: string | null;
  institute_district: string | null;
  institute_score_type: string | null;
  institute_score_scale: number | null;
}

/**
 * Every account, with its display name and (for students and institute
 * administrators) the institute it belongs to. A scheduled account is still
 * found here: that is how it reaches the cancellation screen.
 */
const ACCOUNT_QUERY = `
  SELECT a.id, a.role, a.email, a.username, a.password_hash,
         COALESCE(ia.full_name, r.contact_person_name, s.full_name, pa.full_name, a.email) AS display_name,
         a.email_notifications, a.two_factor_enabled, a.onboarding_completed_at,
         a.deletion_scheduled_at, a.deletion_source,
         COALESCE(ia.institute_id, s.institute_id) AS own_institute_id,
         i.id AS institute_id, i.name AS institute_name, i.aishe_code AS institute_aishe_code,
         i.state AS institute_state, i.district AS institute_district,
         i.score_type AS institute_score_type, i.score_scale AS institute_score_scale
    FROM accounts a
    LEFT JOIN institute_admins ia ON ia.account_id = a.id
    LEFT JOIN placenet_admins pa ON pa.account_id = a.id
    LEFT JOIN recruiters r ON r.account_id = a.id
    LEFT JOIN students s ON s.account_id = a.id
    -- A scheduled or deleted institute has no portal, so the account keeps its
    -- tenant id but loses the institute itself.
    LEFT JOIN institutes i ON i.id = COALESCE(ia.institute_id, s.institute_id)
                          AND i.deleted_at IS NULL AND i.deletion_scheduled_at IS NULL
`;

const toAccount = (row: AccountQueryRow): AccountRow => ({
  id: row.id,
  kind: row.role,
  email: row.email,
  username: row.username ?? null,
  passwordHash: row.password_hash,
  displayName: row.display_name ?? row.email,
  emailNotifications: row.email_notifications !== false,
  twoFactorEnabled: row.two_factor_enabled === true,
  instituteId: row.institute_id ?? row.own_institute_id ?? null,
  instituteName: row.institute_name ?? null,
  instituteAisheCode: row.institute_aishe_code ?? null,
  instituteState: row.institute_state ?? null,
  instituteDistrict: row.institute_district ?? null,
  instituteScoreType: row.institute_score_type ?? null,
  instituteScoreScale: numOrNull(row.institute_score_scale),
  onboardingCompletedAt: iso(row.onboarding_completed_at),
  deletionScheduledAt: iso(row.deletion_scheduled_at),
  deletionSource: row.deletion_source ?? null,
});

export const accountRepository = {
  /** All accounts using this email address (normally zero or one). */
  async findByEmail(email: string): Promise<AccountRow[]> {
    const rows = await db.query<AccountQueryRow>(`${ACCOUNT_QUERY} WHERE lower(a.email) = lower($1)`, [email]);
    return rows.map(toAccount);
  },

  /** Institute administrators, recruiters and the platform admin may sign in with a username. */
  async findByUsername(username: string): Promise<AccountRow[]> {
    const rows = await db.query<AccountQueryRow>(
      `${ACCOUNT_QUERY}
        WHERE lower(a.username) = lower($1)
          AND a.role IN ('INSTITUTE_ADMIN', 'RECRUITER', 'PLACENET_ADMIN')`,
      [username],
    );
    return rows.map(toAccount);
  },

  async findById(kind: Role, id: string): Promise<AccountRow | null> {
    const row = await db.queryOne<AccountQueryRow>(`${ACCOUNT_QUERY} WHERE a.id = $1 AND a.role = $2`, [id, kind]);
    return row ? toAccount(row) : null;
  },

  /** True when the email is used by any account type, including one awaiting deletion. */
  async emailExists(email: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM accounts WHERE lower(email) = lower($1)) AS exists',
      [email],
    );
    return row?.exists ?? false;
  },

  async usernameExists(username: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM accounts WHERE lower(username) = lower($1)) AS exists',
      [username],
    );
    return row?.exists ?? false;
  },

  async setEmailNotifications(kind: Role, id: string, enabled: boolean): Promise<boolean> {
    const changed = await db.execute(
      'UPDATE accounts SET email_notifications = $3, updated_at = $4 WHERE id = $1 AND role = $2',
      [id, kind, enabled, nowIso()],
    );
    return changed > 0;
  },

  /** Turns the email second factor on or off. Only the roles that may use it. */
  async setTwoFactor(kind: Role, id: string, enabled: boolean): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE accounts SET two_factor_enabled = $3, updated_at = $4
        WHERE id = $1 AND role = $2 AND role IN ('RECRUITER', 'INSTITUTE_ADMIN', 'PLACENET_ADMIN')`,
      [id, kind, enabled, nowIso()],
    );
    return changed > 0;
  },

  async setPassword(kind: Role, id: string, passwordHash: string): Promise<boolean> {
    const changed = await db.execute(
      'UPDATE accounts SET password_hash = $3, updated_at = $4 WHERE id = $1 AND role = $2',
      [id, kind, passwordHash, nowIso()],
    );
    return changed > 0;
  },

  /**
   * The institute administrator's one-time setup: pick a username and give the
   * account a name. The username must be free across every account type that
   * can sign in with one, so a person never has to guess which tab to use.
   */
  async completeInstituteAdminSetup(adminId: string, input: { username: string; fullName: string }): Promise<boolean> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const taken = await tx.queryOne<{ id: string }>(
        'SELECT id FROM accounts WHERE lower(username) = lower($1) AND id <> $2 LIMIT 1',
        [input.username, adminId],
      );
      if (taken) return false;

      const changed = await tx.execute(
        `UPDATE accounts
            SET username = $2, onboarding_completed_at = $3, updated_at = $3
          WHERE id = $1 AND role = 'INSTITUTE_ADMIN'`,
        [adminId, input.username, now],
      );
      if (changed === 0) return false;
      await tx.execute('UPDATE institute_admins SET full_name = $2 WHERE account_id = $1', [adminId, input.fullName]);
      return true;
    });
  },

  /** Used by the notification emails to reach the administrator of an institute. */
  async findAdminForInstitute(instituteId: string): Promise<AccountRow | null> {
    const row = await db.queryOne<AccountQueryRow>(
      `${ACCOUNT_QUERY}
        WHERE a.role = 'INSTITUTE_ADMIN'
          AND ia.institute_id = $1
          AND a.deletion_scheduled_at IS NULL
        ORDER BY a.created_at ASC
        LIMIT 1`,
      [instituteId],
    );
    return row ? toAccount(row) : null;
  },
};
