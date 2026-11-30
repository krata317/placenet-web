import type { Options, Store } from 'express-rate-limit';
import { writeQuery } from '../db/neo4j';

interface CounterRow {
  totalHits: number;
  resetAt: string;
}

/**
 * Rate-limit counters in Neo4j.
 *
 * The default memory store forgets every counter on restart and is per-process,
 * so a deploy hands an attacker a clean slate and a second instance sees its own
 * limits. These counters survive both. Only the handful of routes behind a
 * limiter ever touch this, so the write cost is negligible.
 */
export class Neo4jRateLimitStore implements Store {
  private windowMs = 60_000;

  /** `scope` keeps login and registration counters apart in the same graph. */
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

    const rows = await writeQuery<CounterRow>(
      `MERGE (r:RateLimit {key: $key})
       ON CREATE SET r.count = 0, r.resetAt = $resetAt
       WITH r
       SET r.count = CASE WHEN r.resetAt <= $now THEN 1 ELSE r.count + 1 END,
           r.resetAt = CASE WHEN r.resetAt <= $now THEN $resetAt ELSE r.resetAt END
       RETURN r.count AS totalHits, r.resetAt AS resetAt`,
      { key: this.keyFor(key), now: now.toISOString(), resetAt },
    );

    const row = rows[0];
    return { totalHits: row?.totalHits ?? 1, resetTime: row ? new Date(row.resetAt) : undefined };
  }

  async decrement(key: string): Promise<void> {
    await writeQuery(
      `MATCH (r:RateLimit {key: $key})
       SET r.count = CASE WHEN r.count > 0 THEN r.count - 1 ELSE 0 END`,
      { key: this.keyFor(key) },
    );
  }

  async resetKey(key: string): Promise<void> {
    await writeQuery('MATCH (r:RateLimit {key: $key}) DELETE r', { key: this.keyFor(key) });
  }
}

/** Removes counters whose window has closed. Called by the housekeeping loop. */
export async function pruneRateLimits(now: string): Promise<void> {
  await writeQuery('MATCH (r:RateLimit) WHERE r.resetAt <= $now DELETE r', { now });
}
