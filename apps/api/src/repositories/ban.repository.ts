import { db } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type { BannedEmail } from '@placenet/shared';

/**
 * An address an institute has refused. Only a deliberate rejection creates one;
 * a request that simply expires does not, so an unreviewed student is not
 * locked out of their own institute.
 */
export const banRepository = {
  async add(instituteId: string, email: string, emailKey: string, reason: string | null): Promise<void> {
    const now = nowIso();
    await db.execute(
      `INSERT INTO email_bans (id, institute_id, email, email_key, reason, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6)
       ON CONFLICT (institute_id, email_key)
       DO UPDATE SET email = EXCLUDED.email, reason = EXCLUDED.reason, updated_at = EXCLUDED.updated_at`,
      [newId('ban'), instituteId, email, emailKey, reason, now],
    );
  },

  async remove(instituteId: string, id: string): Promise<boolean> {
    const changed = await db.execute('DELETE FROM email_bans WHERE id = $1 AND institute_id = $2', [id, instituteId]);
    return changed > 0;
  },

  async list(instituteId: string): Promise<BannedEmail[]> {
    const rows = await db.query<{ id: string; email: string; reason: string | null; created_at: Date }>(
      `SELECT id, email, reason, created_at
         FROM email_bans
        WHERE institute_id = $1
        ORDER BY created_at DESC
        LIMIT 200`,
      [instituteId],
    );
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      reason: row.reason ?? null,
      createdAt: iso(row.created_at) as string,
    }));
  },

  async isBanned(instituteId: string, emailKey: string): Promise<boolean> {
    const row = await db.queryOne<{ exists: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM email_bans WHERE institute_id = $1 AND email_key = $2) AS exists',
      [instituteId, emailKey],
    );
    return row?.exists ?? false;
  },
};
