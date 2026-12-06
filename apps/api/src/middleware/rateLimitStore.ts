import type { Options, Store } from 'express-rate-limit';
import { db } from '../db/pool';

/**
 * Rate-limit counters in PostgreSQL.
 *
 * The default memory store forgets every counter on restart and is per-process,
 * so a deploy hands an attacker a clean slate and a second instance sees its own
 * limits. These counters survive both. Only the handful of routes behind a
 * limiter ever touch this, so the write cost is negligible.
 */
export class PgRateLimitStore implements Store {
  private windowMs = 60_000;

  /** `scope` keeps login and registration counters apart in the same table. */
  constructor(private readonly scope: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private keyFor(key: string): string {
    return `${this.scope}:${key}`;
  }

  async increment(key: string): Promise<{ totalHits: number; resetTime: Date | undefined }> {
    const now = new Date();
    const resetAt = new Date(now.getTime() + this.windowMs).toISOString();

    const row = await db.queryOne<{ count: number; reset_at: Date }>(
      `INSERT INTO rate_limits (key, count, reset_at)
       VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE
         SET count = CASE WHEN rate_limits.reset_at <= $3 THEN 1 ELSE rate_limits.count + 1 END,
             reset_at = CASE WHEN rate_limits.reset_at <= $3 THEN $2 ELSE rate_limits.reset_at END
       RETURNING count, reset_at`,
      [this.keyFor(key), resetAt, now.toISOString()],
    );

    return {
      totalHits: Number(row?.count ?? 1),
      resetTime: row ? new Date(row.reset_at) : undefined,
    };
  }

  async decrement(key: string): Promise<void> {
    await db.execute(
      'UPDATE rate_limits SET count = CASE WHEN count > 0 THEN count - 1 ELSE 0 END WHERE key = $1',
      [this.keyFor(key)],
    );
  }

  async resetKey(key: string): Promise<void> {
    await db.execute('DELETE FROM rate_limits WHERE key = $1', [this.keyFor(key)]);
  }
}

/** Removes counters whose window has closed. Called by the housekeeping loop. */
export async function pruneRateLimits(now: string): Promise<void> {
  await db.execute('DELETE FROM rate_limits WHERE reset_at <= $1', [now]);
}
