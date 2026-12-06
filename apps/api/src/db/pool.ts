import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';
import { env } from '../config/env';

/**
 * PostgreSQL access.
 *
 * The whole backend talks to the database through the small `Db` surface below:
 * a pool for standalone statements and a transaction-scoped one for anything
 * that must commit together. Repositories never import `pg` directly, so the
 * connection details live in exactly one place.
 */

const { Pool, types } = pg;

// `count(*)` comes back as int8 and scores as numeric; both are small numbers
// here, and returning them as strings would leak into the API responses.
types.setTypeParser(20, (value) => Number(value));
types.setTypeParser(1700, (value) => Number(value));

/**
 * Lightsail's managed PostgreSQL presents a certificate signed by the RDS CA,
 * which Node does not trust out of the box. `?sslmode=no-verify` keeps the
 * connection encrypted without failing the handshake. Local development has no
 * TLS at all.
 */
function sslFor(url: string): pg.PoolConfig['ssl'] {
  if (/[?&]sslmode=no-verify\b/.test(url)) return { rejectUnauthorized: false };
  return undefined;
}

let pool: pg.Pool | null = null;
let connectionString = env.DATABASE_URL;

function getPool(): pg.Pool {
  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: sslFor(connectionString),
      max: env.DATABASE_POOL_SIZE,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: 'placenet-api',
    });
    pool.on('error', (error) => {
      // An idle client dropped by the server must never take the process down.
      console.error('[db] idle client error', error.message);
    });
  }
  return pool;
}

export interface Db {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<number>;
}

const wrap = (runner: { query: (sql: string, params?: unknown[]) => Promise<pg.QueryResult> }): Db => ({
  async query<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await runner.query(sql, params);
    return result.rows as T[];
  },
  async queryOne<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | null> {
    const result = await runner.query(sql, params);
    return (result.rows[0] as T | undefined) ?? null;
  },
  async execute(sql: string, params: unknown[] = []): Promise<number> {
    const result = await runner.query(sql, params);
    return result.rowCount ?? 0;
  },
});

export const db: Db = {
  query: (sql, params) => wrap(getPool()).query(sql, params),
  queryOne: (sql, params) => wrap(getPool()).queryOne(sql, params),
  execute: (sql, params) => wrap(getPool()).execute(sql, params),
};

/**
 * Runs `work` inside one transaction. Everything the callback does through the
 * given `Db` commits together, or rolls back together when it throws.
 */
export async function withTransaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
  const client: PoolClient = await getPool().connect();
  const tx = wrap(client);
  try {
    await client.query('BEGIN');
    const result = await work(tx);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function verifyConnectivity(): Promise<void> {
  await getPool().query('SELECT 1');
}

export async function closePool(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}

/** Points every later statement at another database. Used by the test harness. */
export function setDatabaseUrl(url: string): void {
  connectionString = url;
  if (pool) {
    const previous = pool;
    pool = null;
    void previous.end();
  }
}

export function currentDatabaseUrl(): string {
  return connectionString;
}

const CONSTRAINT_CODES = new Set(['23505', '23503', '23514']);

/** Unique, foreign-key or check violation. Callers translate these into 409s. */
export function isConstraintError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && CONSTRAINT_CODES.has(code);
}
