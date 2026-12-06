import { closePool, currentDatabaseUrl, db, verifyConnectivity } from '../db/pool';
import { resetSchema } from '../db/migrate';

/**
 * Destructive reset of the Placenet database.
 *
 * It refuses to run unless the operator repeats the exact database name from
 * DATABASE_URL, so it can never be pointed at a database by accident:
 *
 *   npm run db:reset -- --confirm=placenet
 *
 * Dropping the `public` schema removes every table, index and constraint this
 * project owns, then the migrations rebuild them from scratch.
 */
async function main(): Promise<number> {
  const url = new URL(currentDatabaseUrl());
  const expected = url.pathname.replace(/^\//, '');
  const arg = process.argv.find((value) => value.startsWith('--confirm='));
  const supplied = arg ? arg.slice('--confirm='.length) : '';

  console.log(`Target host:     ${url.host}`);
  console.log(`Target database: ${expected}`);
  console.log('');

  if (expected === 'postgres' || expected === 'template1') {
    console.error('Refusing to reset a maintenance database.');
    return 1;
  }

  if (supplied !== expected) {
    console.error('Refusing to reset without an exact confirmation.');
    console.error(`Re-run with: npm run db:reset -- --confirm=${expected}`);
    return 1;
  }

  await verifyConnectivity();

  const before = await db.queryOne<{ total: number }>(
    `SELECT count(*)::int AS total
       FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  console.log(`Dropping ${before?.total ?? 0} table(s) in the public schema ...`);
  await resetSchema();
  console.log('Recreated the schema from the migrations.');
  console.log('The database is empty and ready. Institutes can now register through the app.');
  return 0;
}

main()
  .then(async (code) => {
    await closePool();
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(`Reset failed: ${error instanceof Error ? error.message : String(error)}`);
    await closePool();
    process.exit(1);
  });
