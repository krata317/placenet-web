import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { HISTORY_PREVIEW_LIMIT, REGISTRATION_WINDOW_DAYS } from '@placenet/shared';
import type { RegistrationRequestKind, RegistrationRequestStatus, RegistrationRequestSummary } from '@placenet/shared';

/**
 * A verified institute or recruiter asking the Placenet admin for an account.
 * The chosen password is carried (hashed) so approval can create the account
 * without asking for it again.
 */
export interface RegistrationRequestRow {
  id: string;
  pendingKey: string | null;
  kind: RegistrationRequestKind;
  email: string;
  emailKey: string;
  passwordHash: string;
  description: string | null;
  instituteName: string | null;
  aisheCode: string | null;
  state: string | null;
  district: string | null;
  companyName: string | null;
  companyNameKey: string | null;
  website: string | null;
  status: RegistrationRequestStatus;
  remarks: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RequestQueryRow {
  id: string;
  pending_key: string | null;
  kind: RegistrationRequestKind;
  email: string;
  email_key: string;
  password_hash: string;
  description: string | null;
  institute_name: string | null;
  aishe_code: string | null;
  state: string | null;
  district: string | null;
  company_name: string | null;
  company_name_key: string | null;
  website: string | null;
  status: RegistrationRequestStatus;
  remarks: string | null;
  decided_by: string | null;
  decided_at: Date | null;
  created_at: Date;
  updated_at: Date;
  expires_at?: Date;
  decided_by_name?: string | null;
}

const BARE_PROJECTION = `id, pending_key, kind, email, email_key, password_hash, description,
  institute_name, aishe_code, state, district, company_name, company_name_key, website,
  status, remarks, decided_by, decided_at, created_at, updated_at`;

const PROJECTION = BARE_PROJECTION.split(',').map((column) => `r.${column.trim()}`).join(', ');

const toRow = (row: RequestQueryRow): RegistrationRequestRow => ({
  id: row.id,
  pendingKey: row.pending_key ?? null,
  kind: row.kind,
  email: row.email,
  emailKey: row.email_key,
  passwordHash: row.password_hash,
  description: row.description ?? null,
  instituteName: row.institute_name ?? null,
  aisheCode: row.aishe_code ?? null,
  state: row.state ?? null,
  district: row.district ?? null,
  companyName: row.company_name ?? null,
  companyNameKey: row.company_name_key ?? null,
  website: row.website ?? null,
  status: row.status,
  remarks: row.remarks ?? null,
  decidedBy: row.decided_by ?? null,
  decidedAt: iso(row.decided_at),
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
});

const toSummary = (row: RequestQueryRow): RegistrationRequestSummary => ({
  id: row.id,
  kind: row.kind,
  email: row.email,
  description: row.description ?? null,
  instituteName: row.institute_name ?? null,
  aisheCode: row.aishe_code ?? null,
  state: row.state ?? null,
  district: row.district ?? null,
  companyName: row.company_name ?? null,
  website: row.website ?? null,
  status: row.status,
  remarks: row.remarks ?? null,
  decidedAt: iso(row.decided_at),
  createdAt: iso(row.created_at) as string,
  expiresAt: iso(row.expires_at ?? null) ?? '',
  decidedByName: row.decided_by_name ?? null,
});

const SUMMARY_QUERY = `
  SELECT r.id, r.pending_key, r.kind, r.email, r.email_key, r.password_hash, r.description,
         r.institute_name, r.aishe_code, r.state, r.district, r.company_name, r.company_name_key, r.website,
         r.status, r.remarks, r.decided_by, r.decided_at, r.created_at, r.updated_at,
         r.created_at + make_interval(days => ${REGISTRATION_WINDOW_DAYS}) AS expires_at,
         pa.full_name AS decided_by_name
    FROM registration_requests r
    LEFT JOIN placenet_admins pa ON pa.account_id = r.decided_by
`;

export const registrationRequestRepository = {
  async create(input: {
    kind: RegistrationRequestKind;
    email: string;
    emailKey: string;
    passwordHash: string;
    description: string | null;
    instituteName?: string | null;
    aisheCode?: string | null;
    state?: string | null;
    district?: string | null;
    companyName?: string | null;
    companyNameKey?: string | null;
    website?: string | null;
  }): Promise<RegistrationRequestRow | null> {
    const id = newId('rrq');
    const now = nowIso();
    const pendingKey = `${input.kind}:${input.kind === 'INSTITUTE' ? input.aisheCode : input.companyNameKey}`;

    // One open request per institute or company; the partial unique index is
    // the guard, so a concurrent duplicate simply inserts nothing.
    const row = await db.queryOne<RequestQueryRow>(
      `INSERT INTO registration_requests (id, kind, email, email_key, password_hash, description,
                                          institute_name, aishe_code, state, district, company_name,
                                          company_name_key, website, status, remarks, decided_by, decided_at,
                                          pending_key, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'PENDING', NULL, NULL, NULL, $14, $15, $15)
       ON CONFLICT DO NOTHING
       RETURNING ${BARE_PROJECTION}`,
      [
        id,
        input.kind,
        input.email,
        input.emailKey,
        input.passwordHash,
        input.description,
        input.instituteName ?? null,
        input.aisheCode ?? null,
        input.state ?? null,
        input.district ?? null,
        input.companyName ?? null,
        input.companyNameKey ?? null,
        input.website ?? null,
        pendingKey,
        now,
      ],
    );
    return row ? toRow(row) : null;
  },

  /**
   * Everything still waiting, plus only the latest few that were decided.
   * Approved rows duplicate an account and rejected ones were explained by
   * email, so older decisions are neither shown nor kept.
   */
  async list(filters: {
    status: RegistrationRequestStatus | null;
    kind: RegistrationRequestKind | null;
    decidedLimit?: number;
  }): Promise<RegistrationRequestSummary[]> {
    const rows = await db.query<RequestQueryRow>(
      `${SUMMARY_QUERY}
        WHERE ($1::text IS NULL OR r.status = $1)
          AND ($2::text IS NULL OR r.kind = $2)
          AND (r.status = 'PENDING' OR r.id IN (
            SELECT id FROM registration_requests
             WHERE status <> 'PENDING'
             ORDER BY created_at DESC
             LIMIT $3
          ))
        ORDER BY (r.status = 'PENDING') DESC, r.created_at DESC`,
      [filters.status, filters.kind, filters.decidedLimit ?? HISTORY_PREVIEW_LIMIT],
    );
    return rows.map(toSummary);
  },

  async findById(id: string): Promise<RegistrationRequestRow | null> {
    const row = await db.queryOne<RequestQueryRow>(`SELECT ${PROJECTION} FROM registration_requests r WHERE r.id = $1`, [
      id,
    ]);
    return row ? toRow(row) : null;
  },

  /** Closes a pending request. `pending_key` is released so a rejection is not a ban. */
  async decide(input: {
    id: string;
    status: Exclude<RegistrationRequestStatus, 'PENDING'>;
    remarks: string | null;
    adminId: string;
  }): Promise<RegistrationRequestRow | null> {
    const row = await db.queryOne<RequestQueryRow>(
      `UPDATE registration_requests r
          SET status = $2, remarks = $3, decided_by = $4, decided_at = $5, updated_at = $5, pending_key = NULL
        WHERE r.id = $1 AND r.status = 'PENDING'
        RETURNING ${PROJECTION}`,
      [input.id, input.status, input.remarks, input.adminId, nowIso()],
    );
    return row ? toRow(row) : null;
  },

  async findSummaryById(id: string): Promise<RegistrationRequestSummary | null> {
    const row = await db.queryOne<RequestQueryRow>(`${SUMMARY_QUERY} WHERE r.id = $1`, [id]);
    return row ? toSummary(row) : null;
  },

  /**
   * Approves a request and creates the account in the same transaction, so an
   * email or institute that was taken in the meantime cannot leave a decided
   * request without an account behind.
   */
  async approve(input: {
    id: string;
    remarks: string | null;
    adminId: string;
  }): Promise<
    | { status: 'ok'; kind: RegistrationRequestKind; email: string; name: string }
    | { status: 'missing' }
    | { status: 'conflict' }
  > {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const request = await tx.queryOne<RequestQueryRow>(
        `SELECT ${PROJECTION} FROM registration_requests r
          WHERE r.id = $1 AND r.status = 'PENDING'
          FOR UPDATE`,
        [input.id],
      );
      if (!request) return { status: 'missing' } as const;

      const clash = await tx.queryOne<{
        email_owner: string | null;
        institute_id: string | null;
        company_id: string | null;
      }>(
        `SELECT (SELECT id FROM accounts WHERE lower(email) = lower($1)) AS email_owner,
                (SELECT id FROM institutes WHERE aishe_code = $2) AS institute_id,
                (SELECT id FROM recruiters WHERE company_name_key = $3) AS company_id`,
        [
          request.email,
          request.kind === 'INSTITUTE' ? request.aishe_code : null,
          request.kind === 'RECRUITER' ? request.company_name_key : null,
        ],
      );
      if (clash?.email_owner || clash?.institute_id || clash?.company_id) {
        return { status: 'conflict' } as const;
      }

      if (request.kind === 'INSTITUTE') {
        const instituteId = newId('ins');
        const adminId = newId('iad');
        await tx.execute(
          `INSERT INTO institutes (id, aishe_code, name, state, district, website, contact_email, contact_phone,
                                   score_type, score_scale, active, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, NULL, $6, NULL, 'PERCENTAGE', NULL, true, $7, $7)`,
          [
            instituteId,
            request.aishe_code,
            request.institute_name,
            request.state,
            request.district,
            request.email,
            now,
          ],
        );
        await tx.execute(
          `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                                 onboarding_completed_at, created_at, updated_at)
           VALUES ($1, 'INSTITUTE_ADMIN', $2, NULL, $3, true, NULL, $4, $4)`,
          [adminId, request.email, request.password_hash, now],
        );
        await tx.execute(
          'INSERT INTO institute_admins (account_id, institute_id, full_name) VALUES ($1, $2, NULL)',
          [adminId, instituteId],
        );
      } else {
        const recruiterId = newId('rec');
        await tx.execute(
          `INSERT INTO accounts (id, role, email, username, password_hash, email_notifications,
                                 onboarding_completed_at, created_at, updated_at)
           VALUES ($1, 'RECRUITER', $2, NULL, $3, true, NULL, $4, $4)`,
          [recruiterId, request.email, request.password_hash, now],
        );
        await tx.execute(
          `INSERT INTO recruiters (id, account_id, company_name, company_name_key, website,
                                   contact_person_name, contact_phone, description, created_at, updated_at)
           VALUES ($1, $1, $2, $3, $4, NULL, NULL, NULL, $5, $5)`,
          [recruiterId, request.company_name, request.company_name_key, request.website, now],
        );
      }

      await tx.execute(
        `UPDATE registration_requests
            SET status = 'APPROVED', remarks = $2, decided_by = $3, decided_at = $4, updated_at = $4, pending_key = NULL
          WHERE id = $1`,
        [input.id, input.remarks, input.adminId, now],
      );

      return {
        status: 'ok',
        kind: request.kind,
        email: request.email,
        name: request.kind === 'INSTITUTE' ? request.institute_name ?? 'your institute' : request.company_name ?? 'your company',
      } as const;
    });
  },

  /**
   * Rejects every application nobody answered within the window. The email and
   * the institute/company key are released, so a fresh application is possible.
   */
  async expireDue(cutoff: string): Promise<{ email: string; kind: RegistrationRequestKind; name: string }[]> {
    const rows = await db.query<{ email: string; kind: RegistrationRequestKind; institute_name: string | null; company_name: string | null }>(
      `UPDATE registration_requests
          SET status = 'REJECTED', remarks = $2, decided_at = $3, updated_at = $3, pending_key = NULL
        WHERE status = 'PENDING' AND created_at <= $1
        RETURNING email, kind, institute_name, company_name`,
      [cutoff, 'Closed automatically: the request was not reviewed in time. You can apply again.', nowIso()],
    );
    return rows.map((row) => ({
      email: row.email,
      kind: row.kind,
      name: (row.kind === 'INSTITUTE' ? row.institute_name : row.company_name) ?? 'your request',
    }));
  },

  /** Keeps the latest few decided applications, drops the rest. */
  async pruneDecided(keep = HISTORY_PREVIEW_LIMIT): Promise<number> {
    return db.execute(
      `DELETE FROM registration_requests
        WHERE status <> 'PENDING'
          AND id NOT IN (
            SELECT id FROM registration_requests
             WHERE status <> 'PENDING'
             ORDER BY created_at DESC
             LIMIT $1
          )`,
      [keep],
    );
  },

  /** The platform administrator's "Clear" button. */
  async clearDecided(): Promise<number> {
    return db.execute("DELETE FROM registration_requests WHERE status <> 'PENDING'");
  },

  async countPending(): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      "SELECT count(*)::int AS total FROM registration_requests WHERE status = 'PENDING'",
    );
    return row?.total ?? 0;
  },

  async existsPendingForEmail(emailKey: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM registration_requests WHERE email_key = $1 AND status = 'PENDING') AS exists",
      [emailKey],
    );
    return row?.exists ?? false;
  },

  /**
   * Used at sign-in when no account exists yet. The password hash travels with
   * it so the caller can prove the person owns the request before explaining
   * what happened to it.
   */
  async findForLogin(
    emailKey: string,
    kind: RegistrationRequestKind,
  ): Promise<{ status: RegistrationRequestStatus; passwordHash: string } | null> {
    const row = await db.queryOne<{ status: RegistrationRequestStatus; password_hash: string }>(
      `SELECT status, password_hash
         FROM registration_requests
        WHERE email_key = $1 AND kind = $2
        ORDER BY created_at DESC
        LIMIT 1`,
      [emailKey, kind],
    );
    return row ? { status: row.status, passwordHash: row.password_hash } : null;
  },
};
