import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { RecruiterProfile } from '@placenet/shared';

interface RecruiterQueryRow {
  id: string;
  email: string;
  username: string | null;
  email_notifications: boolean;
  company_name: string | null;
  website: string | null;
  contact_person_name: string | null;
  contact_phone: string | null;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}

const PROFILE_QUERY = `
  SELECT r.id, a.email, a.username, a.email_notifications,
         r.company_name, r.website, r.contact_person_name, r.contact_phone, r.description,
         r.created_at, r.updated_at
    FROM recruiters r
    JOIN accounts a ON a.id = r.account_id
`;

const toProfile = (row: RecruiterQueryRow): RecruiterProfile => ({
  id: row.id,
  email: row.email,
  username: row.username ?? null,
  companyName: row.company_name ?? '',
  website: row.website ?? null,
  contactPersonName: row.contact_person_name ?? '',
  contactPhone: row.contact_phone ?? '',
  description: row.description ?? null,
  emailNotifications: row.email_notifications !== false,
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
});

export const recruiterRepository = {
  async findById(id: string): Promise<RecruiterProfile | null> {
    const row = await db.queryOne<RecruiterQueryRow>(`${PROFILE_QUERY} WHERE r.id = $1`, [id]);
    return row ? toProfile(row) : null;
  },

  async findByCompanyKey(companyNameKey: string): Promise<RecruiterProfile | null> {
    const row = await db.queryOne<RecruiterQueryRow>(`${PROFILE_QUERY} WHERE r.company_name_key = $1`, [
      companyNameKey,
    ]);
    return row ? toProfile(row) : null;
  },

  /**
   * Creates the recruiter account once the Placenet admin approves the request.
   * The username and the optional details are chosen at the first sign-in.
   * Returns null when the email or company name is already registered.
   */
  async create(input: {
    email: string;
    passwordHash: string;
    companyName: string;
    companyNameKey: string;
    website: string | null;
  }): Promise<{ recruiterId: string } | null> {
    const recruiterId = newId('rec');
    const now = nowIso();

    return withTransaction(async (tx) => {
      const clash = await tx.queryOne<{ company_id: string | null; email_owner: string | null }>(
        `SELECT (SELECT id FROM recruiters WHERE company_name_key = $1) AS company_id,
                (SELECT id FROM accounts WHERE lower(email) = lower($2)) AS email_owner`,
        [input.companyNameKey, input.email],
      );
      if (clash?.company_id || clash?.email_owner) return null;

      await tx.execute(
        `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                               onboarding_completed_at, created_at, updated_at)
         VALUES ($1, 'RECRUITER', $2, NULL, $3, true, NULL, $4, $4)`,
        [recruiterId, input.email, input.passwordHash, now],
      );
      await tx.execute(
        `INSERT INTO recruiters (id, account_id, company_name, company_name_key, website,
                                 contact_person_name, contact_phone, description, created_at, updated_at)
         VALUES ($1, $1, $2, $3, $4, NULL, NULL, NULL, $5, $5)`,
        [recruiterId, input.companyName, input.companyNameKey, input.website, now],
      );

      return { recruiterId };
    });
  },

  /** The one-time first sign-in: choose a username, optionally add contact details. */
  async completeSetup(
    recruiterId: string,
    input: { username: string; contactPersonName: string | null; contactPhone: string | null; description: string | null },
  ): Promise<boolean> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const taken = await tx.queryOne<{ id: string }>(
        'SELECT id FROM accounts WHERE lower(username) = lower($1) AND id <> $2 LIMIT 1',
        [input.username, recruiterId],
      );
      if (taken) return false;

      const changed = await tx.execute(
        `UPDATE accounts
            SET username = $2, onboarding_completed_at = $3, updated_at = $3
          WHERE id = $1 AND role = 'RECRUITER'`,
        [recruiterId, input.username, now],
      );
      if (changed === 0) return false;

      await tx.execute(
        `UPDATE recruiters
            SET contact_person_name = $2, contact_phone = $3, description = $4, updated_at = $5
          WHERE id = $1`,
        [recruiterId, input.contactPersonName, input.contactPhone, input.description, now],
      );
      return true;
    });
  },

  async updateProfile(
    recruiterId: string,
    changes: {
      companyName: string;
      companyNameKey: string;
      website: string | null;
      contactPersonName: string;
      contactPhone: string;
      description: string | null;
    },
  ): Promise<'ok' | 'conflict' | 'not_found'> {
    return withTransaction(async (tx) => {
      const owner = await tx.queryOne<{ id: string }>('SELECT id FROM recruiters WHERE id = $1', [recruiterId]);
      if (!owner) return 'not_found';

      const clash = await tx.queryOne<{ id: string }>(
        'SELECT id FROM recruiters WHERE company_name_key = $1 AND id <> $2 LIMIT 1',
        [changes.companyNameKey, recruiterId],
      );
      if (clash) return 'conflict';

      await tx.execute(
        `UPDATE recruiters
            SET company_name = $2, company_name_key = $3, website = $4,
                contact_person_name = $5, contact_phone = $6, description = $7, updated_at = $8
          WHERE id = $1`,
        [
          recruiterId,
          changes.companyName,
          changes.companyNameKey,
          changes.website,
          changes.contactPersonName,
          changes.contactPhone,
          changes.description,
          nowIso(),
        ],
      );
      return 'ok';
    });
  },
};
