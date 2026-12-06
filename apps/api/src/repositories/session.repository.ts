import { db } from '../db/pool';
import { iso } from '../lib/rows';

interface SessionQueryRow {
  data: unknown;
  expires_at: Date;
}

export const sessionRepository = {
  async get(sid: string): Promise<{ data: unknown; expiresAt: string } | null> {
    const row = await db.queryOne<SessionQueryRow>('SELECT data, expires_at FROM sessions WHERE sid = $1', [sid]);
    return row ? { data: row.data, expiresAt: iso(row.expires_at) as string } : null;
  },

  async set(sid: string, data: unknown, expiresAt: string, userId: string | null): Promise<void> {
    await db.execute(
      `INSERT INTO sessions (sid, data, user_id, expires_at)
       VALUES ($1, $2::jsonb, $3, $4)
       ON CONFLICT (sid) DO UPDATE SET data = EXCLUDED.data, user_id = EXCLUDED.user_id, expires_at = EXCLUDED.expires_at`,
      [sid, JSON.stringify(data), userId, expiresAt],
    );
  },

  /** Ends every session belonging to one account (used after a password reset). */
  async destroyForUser(userId: string): Promise<number> {
    return db.execute('DELETE FROM sessions WHERE user_id = $1', [userId]);
  },

  async destroy(sid: string): Promise<void> {
    await db.execute('DELETE FROM sessions WHERE sid = $1', [sid]);
  },

  async pruneExpired(now: string): Promise<number> {
    return db.execute('DELETE FROM sessions WHERE expires_at < $1', [now]);
  },
};
