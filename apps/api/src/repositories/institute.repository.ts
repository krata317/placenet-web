import { db, withTransaction } from '../db/pool';
import { iso, numOrNull } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { Institute, InstituteSummary, ScoreType } from '@placenet/shared';

interface InstituteQueryRow {
  id: string;
  aishe_code: string;
  name: string;
  state: string;
  district: string;
  website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  score_type: ScoreType;
  score_scale: number | null;
  active: boolean;
  created_at: Date;
  updated_at: Date;
}

const PROJECTION = `id, aishe_code, name, state, district, website, contact_email, contact_phone,
  score_type, score_scale, active, created_at, updated_at`;

const toInstitute = (row: InstituteQueryRow): Institute => ({
  id: row.id,
  aisheCode: row.aishe_code,
  name: row.name,
  state: row.state,
  district: row.district,
  website: row.website ?? null,
  contactEmail: row.contact_email ?? null,
  contactPhone: row.contact_phone ?? null,
  scoreType: row.score_type === 'CGPA' ? 'CGPA' : 'PERCENTAGE',
  scoreScale: numOrNull(row.score_scale),
  active: row.active !== false,
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
});

export type InstituteRecord = Institute;

export interface CreateInstituteInput {
  aisheCode: string;
  name: string;
  state: string;
  district: string;
  website: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

export const instituteRepository = {
  /** Registered institutes, for the student's institute picker. */
  async listActive(q = '', limit = 20): Promise<InstituteSummary[]> {
    const rows = await db.query<InstituteQueryRow>(
      `SELECT ${PROJECTION}
         FROM institutes
        WHERE active = true AND deleted_at IS NULL AND deletion_scheduled_at IS NULL
          AND ($1 = '' OR lower(name) LIKE '%' || lower($1) || '%')
        ORDER BY lower(name) ASC
        LIMIT $2`,
      [q.trim(), limit],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      aisheCode: row.aishe_code,
      state: row.state,
      district: row.district,
      scoreType: row.score_type === 'CGPA' ? 'CGPA' : 'PERCENTAGE',
      scoreScale: numOrNull(row.score_scale),
    }));
  },

  async findById(id: string): Promise<InstituteRecord | null> {
    const row = await db.queryOne<InstituteQueryRow>(`SELECT ${PROJECTION} FROM institutes WHERE id = $1`, [id]);
    return row ? toInstitute(row) : null;
  },

  async findByAisheCode(aisheCode: string): Promise<InstituteRecord | null> {
    const row = await db.queryOne<InstituteQueryRow>(`SELECT ${PROJECTION} FROM institutes WHERE aishe_code = $1`, [
      aisheCode,
    ]);
    return row ? toInstitute(row) : null;
  },

  /** Which of these AISHE codes already have an account. Used by the picker. */
  async registeredAisheCodes(codes: string[]): Promise<Set<string>> {
    if (codes.length === 0) return new Set();
    const rows = await db.query<{ aishe_code: string }>(
      'SELECT aishe_code FROM institutes WHERE aishe_code = ANY($1::text[])',
      [codes],
    );
    return new Set(rows.map((row) => row.aishe_code));
  },

  /**
   * Creates the institute and its first administrator in one transaction, after
   * the Placenet admin approves the request. The username and scoring system are
   * chosen in the administrator's first sign-in, so both start empty.
   */
  async createWithAdmin(
    institute: CreateInstituteInput,
    admin: { email: string; passwordHash: string },
  ): Promise<{ instituteId: string; adminId: string } | null> {
    const instituteId = newId('ins');
    const adminId = newId('iad');
    const now = nowIso();

    return withTransaction(async (tx) => {
      const clash = await tx.queryOne<{ institute_id: string | null; email_owner: string | null }>(
        `SELECT (SELECT id FROM institutes WHERE aishe_code = $1) AS institute_id,
                (SELECT id FROM accounts WHERE lower(email) = lower($2)) AS email_owner`,
        [institute.aisheCode, admin.email],
      );
      if (clash?.institute_id || clash?.email_owner) return null;

      await tx.execute(
        `INSERT INTO institutes (id, aishe_code, name, state, district, website, contact_email, contact_phone,
                                 score_type, score_scale, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PERCENTAGE', NULL, true, $9, $9)`,
        [
          instituteId,
          institute.aisheCode,
          institute.name,
          institute.state,
          institute.district,
          institute.website,
          institute.contactEmail,
          institute.contactPhone,
          now,
        ],
      );
      await tx.execute(
        `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                               onboarding_completed_at, created_at, updated_at)
         VALUES ($1, 'INSTITUTE_ADMIN', $2, NULL, $3, true, NULL, $4, $4)`,
        [adminId, admin.email, admin.passwordHash, now],
      );
      await tx.execute('INSERT INTO institute_admins (account_id, institute_id, full_name) VALUES ($1, $2, NULL)', [
        adminId,
        instituteId,
      ]);

      return { instituteId, adminId };
    });
  },

  /**
   * Only the fields present in `changes` are written, so clearing one field
   * (an empty website) is different from not touching it.
   */
  async updateProfile(
    instituteId: string,
    changes: { website?: string | null; contactEmail?: string | null; contactPhone?: string | null },
  ): Promise<boolean> {
    const columns: Record<string, string | null> = {};
    if (changes.website !== undefined) columns.website = changes.website;
    if (changes.contactEmail !== undefined) columns.contact_email = changes.contactEmail;
    if (changes.contactPhone !== undefined) columns.contact_phone = changes.contactPhone;

    const entries = Object.entries(columns);
    if (entries.length === 0) return true;

    const params: unknown[] = [instituteId];
    const assignments = entries.map(([column, value]) => {
      params.push(value);
      return `${column} = $${params.length}`;
    });
    params.push(nowIso());
    assignments.push(`updated_at = $${params.length}`);

    const changed = await db.execute(
      `UPDATE institutes SET ${assignments.join(', ')} WHERE id = $1`,
      params,
    );
    return changed > 0;
  },

  /** The scoring system is fixed once, during the administrator's setup. */
  async setScoring(instituteId: string, scoreType: ScoreType, scoreScale: number | null): Promise<void> {
    await db.execute(
      'UPDATE institutes SET score_type = $2, score_scale = $3, updated_at = $4 WHERE id = $1',
      [instituteId, scoreType, scoreScale, nowIso()],
    );
  },
};
