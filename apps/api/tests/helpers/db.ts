import { env } from '../../src/config/env';
import { closePool, db, setDatabaseUrl, verifyConnectivity } from '../../src/db/pool';
import { runMigrations } from '../../src/db/migrate';

/**
 * Integration tests need a real PostgreSQL database. They are opt-in: set
 * TEST_DATABASE_URL to run them, otherwise the suites skip themselves and
 * `npm test` stays green on a machine without a database.
 *
 * The suite empties every table between runs, so pointing it at the database
 * that holds real data is refused.
 */
const testUrl = process.env.TEST_DATABASE_URL ?? '';

const databaseName = (url: string): string => {
  try {
    return new URL(url).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
};

const appUrl = env.DATABASE_URL;
const targetsDevDatabase =
  Boolean(testUrl) &&
  databaseName(testUrl) === databaseName(appUrl) &&
  new URL(testUrl).host === new URL(appUrl).host;

export const testDbSkipReason: string | null = (() => {
  if (!testUrl) {
    return 'integration tests skipped: set TEST_DATABASE_URL to run them';
  }
  if (targetsDevDatabase) {
    return 'integration tests skipped: TEST_DATABASE_URL points at the development database. Use a dedicated database such as placenet_test.';
  }
  return null;
})();

export const hasTestDb = testDbSkipReason === null;

/** Every table this project owns, in an order that TRUNCATE ... CASCADE accepts. */
const TABLES = [
  'announcements',
  'channel_members',
  'announcement_channels',
  'student_blacklists',
  'login_challenges',
  'shortlists',
  'request_skills',
  'hiring_requests',
  'student_skills',
  'educations',
  'students',
  'skills',
  'courses',
  'institute_admins',
  'placenet_admins',
  'recruiters',
  'institutes',
  'accounts',
  'sessions',
  'onboarding_requests',
  'email_bans',
  'pending_registrations',
  'registration_requests',
  'password_resets',
  'rate_limits',
];

export function useTestDatabase(): void {
  if (!hasTestDb) throw new Error(String(testDbSkipReason));
  setDatabaseUrl(testUrl);
}

export async function connectTestDatabase(): Promise<void> {
  useTestDatabase();
  await verifyConnectivity();
  await runMigrations();
}

export async function resetDatabase(): Promise<void> {
  if (!hasTestDb) throw new Error(String(testDbSkipReason));
  await db.execute(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}

export async function disconnectTestDatabase(): Promise<void> {
  await closePool();
}
