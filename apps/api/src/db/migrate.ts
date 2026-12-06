import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env';
import { db, withTransaction } from './pool';

/**
 * A deliberately small migration runner: every `.sql` file in `migrations/` is
 * applied once, in filename order, inside its own transaction, and recorded in
 * `schema_migrations`. There is no down-migration: a wrong migration is fixed
 * by adding the next one, which is how a project of this size should work.
 */

function migrationsDirectory(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(env.repoRoot, 'apps/api/migrations'),
    resolve(process.cwd(), 'apps/api/migrations'),
    resolve(process.cwd(), 'migrations'),
    resolve(here, '../../migrations'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`The migrations directory could not be found. Tried:\n${candidates.join('\n')}`);
}

const ensureMigrationsTable = async (): Promise<void> => {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
};

export interface MigrationResult {
  applied: string[];
  alreadyApplied: string[];
}

export async function runMigrations(): Promise<MigrationResult> {
  await ensureMigrationsTable();
  const directory = migrationsDirectory();
  const files = readdirSync(directory)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const rows = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
  const done = new Set(rows.map((row) => row.version));

  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  for (const file of files) {
    if (done.has(file)) {
      alreadyApplied.push(file);
      continue;
    }
    const sql = readFileSync(resolve(directory, file), 'utf8');
    await withTransaction(async (tx) => {
      await tx.execute(sql);
      await tx.execute('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
    });
    applied.push(file);
  }

  return { applied, alreadyApplied };
}

/** Drops every table this project owns, then migrates again from scratch. */
export async function resetSchema(): Promise<void> {
  await db.execute('DROP SCHEMA public CASCADE');
  await db.execute('CREATE SCHEMA public');
  await runMigrations();
}
