import { closePool, currentDatabaseUrl, verifyConnectivity } from '../db/pool';
import { runMigrations } from '../db/migrate';

/**
 * Applies every migration that has not run yet. Safe to run on every deploy:
 * already-applied files are skipped.
 */
async function main(): Promise<void> {
  const url = new URL(currentDatabaseUrl());
  console.log(`Connecting to ${url.host}${url.pathname} as ${url.username} ...`);

  try {
    await verifyConnectivity();
  } catch (error) {
    console.error('Cannot reach PostgreSQL. Is the service running and DATABASE_URL correct?');
    console.error(`Details: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }

  const result = await runMigrations();
  if (result.applied.length === 0) {
    console.log(`Schema is up to date (${result.alreadyApplied.length} migration(s) already applied).`);
  } else {
    console.log(`Applied ${result.applied.length} migration(s):`);
    for (const file of result.applied) console.log(`  - ${file}`);
  }
  console.log('\nSchema initialisation complete. No business data was created.');
  console.log('Next: register an institute through the app, or run npm run db:seed for a local shortcut.');
}

main()
  .catch((error: unknown) => {
    console.error(`Schema initialisation failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
