import { db } from '../db/pool';
import { iso } from '../lib/rows';
import { nowIso } from '../lib/ids';
import type { Role } from '@placenet/shared';

/**
 * A pending second factor. Created only after the password has been verified,
 * and consumed by the code that turns it into a session.
 */
export interface LoginChallengeRow {
  id: string;
  accountId: string;
  role: Role;
  email: string;
  otpHash: string;
  attempts: number;
  resends: number;
  lastSentAt: string;
  expiresAt: string;
  consumedAt: string | null;
}

interface ChallengeQueryRow {
  id: string;
  account_id: string;
  role: Role;
  email: string;
  otp_hash: string;
  attempts: number;
  resends: number;
  last_sent_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
}

const SELECT = `
  SELECT c.id, c.account_id, a.role, a.email, c.otp_hash, c.attempts, c.resends,
         c.last_sent_at, c.expires_at, c.consumed_at
    FROM login_challenges c
    JOIN accounts a ON a.id = c.account_id
`;

const toRow = (row: ChallengeQueryRow): LoginChallengeRow => ({
  id: row.id,
  accountId: row.account_id,
  role: row.role,
  email: row.email,
  otpHash: row.otp_hash,
  attempts: row.attempts,
  resends: row.resends,
  lastSentAt: iso(row.last_sent_at) as string,
  expiresAt: iso(row.expires_at) as string,
  consumedAt: iso(row.consumed_at),
});

export const loginChallengeRepository = {
  /** The id is chosen by the caller because the code is hashed against it. */
  async create(input: { id: string; accountId: string; otpHash: string; expiresAt: string }): Promise<void> {
    const now = nowIso();
    await db.execute(
      `INSERT INTO login_challenges (id, account_id, otp_hash, attempts, resends, last_sent_at,
                                     expires_at, created_at)
       VALUES ($1, $2, $3, 0, 0, $4, $5, $4)`,
      [input.id, input.accountId, input.otpHash, now, input.expiresAt],
    );
  },

  async findById(id: string): Promise<LoginChallengeRow | null> {
    const row = await db.queryOne<ChallengeQueryRow>(`${SELECT} WHERE c.id = $1`, [id]);
    return row ? toRow(row) : null;
  },

  async recordFailedAttempt(id: string): Promise<number> {
    const row = await db.queryOne<{ attempts: number }>(
      'UPDATE login_challenges SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts',
      [id],
    );
    return row?.attempts ?? 0;
  },

  /** Replaces the code and counts the resend. */
  async refresh(id: string, otpHash: string, expiresAt: string): Promise<void> {
    await db.execute(
      `UPDATE login_challenges
          SET otp_hash = $2, expires_at = $3, resends = resends + 1, last_sent_at = $4
        WHERE id = $1 AND consumed_at IS NULL`,
      [id, otpHash, expiresAt, nowIso()],
    );
  },

  /** Spends the challenge. Returns false when another request got there first. */
  async consume(id: string): Promise<boolean> {
    const changed = await db.execute(
      'UPDATE login_challenges SET consumed_at = $2 WHERE id = $1 AND consumed_at IS NULL',
      [id, nowIso()],
    );
    return changed > 0;
  },

  /** Signing in again, or turning the setting off, invalidates what is pending. */
  async deleteForAccount(accountId: string): Promise<void> {
    await db.execute('DELETE FROM login_challenges WHERE account_id = $1 AND consumed_at IS NULL', [accountId]);
  },

  async prune(now: string): Promise<number> {
    return db.execute('DELETE FROM login_challenges WHERE expires_at < $1', [now]);
  },
};
