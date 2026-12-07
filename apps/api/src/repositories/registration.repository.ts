import { db } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { RegistrationType } from '@placenet/shared';

export type PendingStatus = 'AWAITING_OTP' | 'VERIFIED' | 'SUBMITTED';

export interface PendingRegistration {
  id: string;
  pendingKey: string;
  type: RegistrationType;
  email: string;
  status: PendingStatus;
  aisheCode: string | null;
  instituteName: string | null;
  state: string | null;
  district: string | null;
  companyName: string | null;
  companyNameKey: string | null;
  website: string | null;
  passwordHash: string | null;
  otpHash: string | null;
  otpExpiresAt: string | null;
  otpAttempts: number;
  otpResends: number;
  otpLastSentAt: string | null;
  tokenHash: string | null;
  tokenExpiresAt: string | null;
  tokenUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface PendingQueryRow {
  id: string;
  pending_key: string;
  type: RegistrationType;
  email: string;
  status: PendingStatus;
  aishe_code: string | null;
  institute_name: string | null;
  state: string | null;
  district: string | null;
  company_name: string | null;
  company_name_key: string | null;
  website: string | null;
  password_hash: string | null;
  otp_hash: string | null;
  otp_expires_at: Date | null;
  otp_attempts: number;
  otp_resends: number;
  otp_last_sent_at: Date | null;
  token_hash: string | null;
  token_expires_at: Date | null;
  token_used_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const PROJECTION = `id, pending_key, type, email, status, aishe_code, institute_name, state, district,
  company_name, company_name_key, website, password_hash, otp_hash, otp_expires_at, otp_attempts,
  otp_resends, otp_last_sent_at, token_hash, token_expires_at, token_used_at, created_at, updated_at`;

const toPending = (row: PendingQueryRow): PendingRegistration => ({
  id: row.id,
  pendingKey: row.pending_key,
  type: row.type,
  email: row.email,
  status: row.status,
  aisheCode: row.aishe_code ?? null,
  instituteName: row.institute_name ?? null,
  state: row.state ?? null,
  district: row.district ?? null,
  companyName: row.company_name ?? null,
  companyNameKey: row.company_name_key ?? null,
  website: row.website ?? null,
  passwordHash: row.password_hash ?? null,
  otpHash: row.otp_hash ?? null,
  otpExpiresAt: iso(row.otp_expires_at),
  otpAttempts: Number(row.otp_attempts ?? 0),
  otpResends: Number(row.otp_resends ?? 0),
  otpLastSentAt: iso(row.otp_last_sent_at),
  tokenHash: row.token_hash ?? null,
  tokenExpiresAt: iso(row.token_expires_at),
  tokenUsedAt: iso(row.token_used_at),
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at) as string,
});

export const registrationRepository = {
  /**
   * Starts (or restarts) a pending registration for one institute or one
   * company name. A previous attempt that never completed is replaced in place,
   * which keeps `pending_key` unique and stops parallel attempts from piling up.
   */
  async startPending(input: {
    type: RegistrationType;
    pendingKey: string;
    email: string;
    aisheCode?: string | null;
    instituteName?: string | null;
    state?: string | null;
    district?: string | null;
    companyName?: string | null;
    companyNameKey?: string | null;
    website?: string | null;
    passwordHash: string;
    otpHash: string;
    otpExpiresAt: string;
  }): Promise<PendingRegistration> {
    const now = nowIso();
    const row = await db.queryOne<PendingQueryRow>(
      `INSERT INTO pending_registrations (id, pending_key, type, email, status, aishe_code, institute_name,
                                          state, district, company_name, company_name_key, website, password_hash,
                                          otp_hash, otp_expires_at, otp_attempts, otp_resends, otp_last_sent_at,
                                          token_hash, token_expires_at, token_used_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'AWAITING_OTP', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 0, 0, $15, NULL, NULL, NULL, $15, $15)
       ON CONFLICT (pending_key) DO UPDATE
         SET type = EXCLUDED.type, email = EXCLUDED.email, status = 'AWAITING_OTP',
             aishe_code = EXCLUDED.aishe_code, institute_name = EXCLUDED.institute_name,
             state = EXCLUDED.state, district = EXCLUDED.district,
             company_name = EXCLUDED.company_name, company_name_key = EXCLUDED.company_name_key,
             website = EXCLUDED.website, password_hash = EXCLUDED.password_hash,
             otp_hash = EXCLUDED.otp_hash, otp_expires_at = EXCLUDED.otp_expires_at,
             otp_last_sent_at = EXCLUDED.otp_last_sent_at, updated_at = EXCLUDED.updated_at
       RETURNING ${PROJECTION}`,
      [
        newId('reg'),
        input.pendingKey,
        input.type,
        input.email,
        input.aisheCode ?? null,
        input.instituteName ?? null,
        input.state ?? null,
        input.district ?? null,
        input.companyName ?? null,
        input.companyNameKey ?? null,
        input.website ?? null,
        input.passwordHash,
        input.otpHash,
        input.otpExpiresAt,
        now,
      ],
    );
    return toPending(row!);
  },

  async findById(id: string): Promise<PendingRegistration | null> {
    const row = await db.queryOne<PendingQueryRow>(
      `SELECT ${PROJECTION} FROM pending_registrations WHERE id = $1`,
      [id],
    );
    return row ? toPending(row) : null;
  },

  async findActiveByKey(pendingKey: string): Promise<PendingRegistration | null> {
    const row = await db.queryOne<PendingQueryRow>(
      `SELECT ${PROJECTION} FROM pending_registrations WHERE pending_key = $1`,
      [pendingKey],
    );
    return row ? toPending(row) : null;
  },

  /** Stores a fresh OTP and resets the attempt counter. */
  async refreshOtp(pendingId: string, otpHash: string, otpExpiresAt: string): Promise<PendingRegistration | null> {
    const row = await db.queryOne<PendingQueryRow>(
      `UPDATE pending_registrations
          SET otp_hash = $2, otp_expires_at = $3, otp_attempts = 0,
              otp_resends = otp_resends + 1, otp_last_sent_at = $4, updated_at = $4, status = 'AWAITING_OTP'
        WHERE id = $1
        RETURNING ${PROJECTION}`,
      [pendingId, otpHash, otpExpiresAt, nowIso()],
    );
    return row ? toPending(row) : null;
  },

  async recordFailedAttempt(pendingId: string): Promise<number> {
    const row = await db.queryOne<{ attempts: number }>(
      `UPDATE pending_registrations
          SET otp_attempts = otp_attempts + 1, updated_at = $2
        WHERE id = $1
        RETURNING otp_attempts AS attempts`,
      [pendingId, nowIso()],
    );
    return Number(row?.attempts ?? 0);
  },

  /** Marks the email as verified and issues the single-use request token. */
  async markVerified(pendingId: string, tokenHash: string, tokenExpiresAt: string): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE pending_registrations
          SET status = 'VERIFIED', token_hash = $2, token_expires_at = $3,
              token_used_at = NULL, otp_hash = NULL, updated_at = $4
        WHERE id = $1`,
      [pendingId, tokenHash, tokenExpiresAt, nowIso()],
    );
    return changed > 0;
  },

  async findByTokenHash(tokenHash: string): Promise<PendingRegistration | null> {
    const row = await db.queryOne<PendingQueryRow>(
      `SELECT ${PROJECTION} FROM pending_registrations WHERE token_hash = $1`,
      [tokenHash],
    );
    return row ? toPending(row) : null;
  },

  /**
   * Atomically consumes the token. Two concurrent redemptions cannot both win:
   * the UPDATE re-evaluates its guard after the first commits.
   */
  async consumeToken(tokenHash: string, now: string): Promise<PendingRegistration | null> {
    const row = await db.queryOne<PendingQueryRow>(
      `UPDATE pending_registrations
          SET token_used_at = $2, status = 'SUBMITTED', updated_at = $2
        WHERE token_hash = $1 AND token_used_at IS NULL AND status = 'VERIFIED' AND token_expires_at > $2
        RETURNING ${PROJECTION}`,
      [tokenHash, now],
    );
    return row ? toPending(row) : null;
  },

  /** Releases a consumed token if the request failed, so the user can retry. */
  async releaseToken(pendingId: string): Promise<void> {
    await db.execute(
      `UPDATE pending_registrations
          SET token_used_at = NULL, status = 'VERIFIED', updated_at = $2
        WHERE id = $1 AND status = 'SUBMITTED'`,
      [pendingId, nowIso()],
    );
  },

  async deleteById(id: string): Promise<void> {
    await db.execute('DELETE FROM pending_registrations WHERE id = $1', [id]);
  },

  /**
   * Housekeeping: drops registrations that were abandoned before the request was
   * sent. Completed registrations delete themselves, so only stale rows remain.
   */
  async deleteStale(before: string): Promise<number> {
    return db.execute('DELETE FROM pending_registrations WHERE updated_at < $1', [before]);
  },
};

export interface PasswordResetRecord {
  id: string;
  tokenHash: string;
  accountKind: string;
  accountId: string;
  email: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

interface PasswordResetRow {
  id: string;
  token_hash: string;
  account_kind: string;
  account_id: string;
  email: string;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
}

const RESET_PROJECTION = 'id, token_hash, account_kind, account_id, email, expires_at, used_at, created_at';

const toReset = (row: PasswordResetRow): PasswordResetRecord => ({
  id: row.id,
  tokenHash: row.token_hash,
  accountKind: row.account_kind,
  accountId: row.account_id,
  email: row.email,
  expiresAt: iso(row.expires_at) as string,
  usedAt: iso(row.used_at),
  createdAt: iso(row.created_at) as string,
});

export const passwordResetRepository = {
  async create(input: {
    tokenHash: string;
    accountKind: string;
    accountId: string;
    email: string;
    expiresAt: string;
  }): Promise<void> {
    // One live reset token per account: any previous one is invalidated.
    await db.execute('DELETE FROM password_resets WHERE account_id = $1 AND used_at IS NULL', [input.accountId]);
    await db.execute(
      `INSERT INTO password_resets (id, token_hash, account_kind, account_id, email, expires_at, used_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)`,
      [newId('prs'), input.tokenHash, input.accountKind, input.accountId, input.email, input.expiresAt, nowIso()],
    );
  },

  async findByTokenHash(tokenHash: string): Promise<PasswordResetRecord | null> {
    const row = await db.queryOne<PasswordResetRow>(
      `SELECT ${RESET_PROJECTION} FROM password_resets WHERE token_hash = $1`,
      [tokenHash],
    );
    return row ? toReset(row) : null;
  },

  /** Atomically consumes the reset token. */
  async consume(tokenHash: string, now: string): Promise<PasswordResetRecord | null> {
    const row = await db.queryOne<PasswordResetRow>(
      `UPDATE password_resets SET used_at = $2
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
        RETURNING ${RESET_PROJECTION}`,
      [tokenHash, now],
    );
    return row ? toReset(row) : null;
  },

  /** Removes links that expired or were used long ago. */
  async prune(cutoff: string): Promise<number> {
    return db.execute('DELETE FROM password_resets WHERE expires_at < $1', [cutoff]);
  },
};
