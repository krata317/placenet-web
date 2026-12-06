import pg from 'pg';
import { env } from '../config/env';

/**
 * Creates the isolated database used by the DB-backed integration tests.
 *
 * The integration suite wipes its target schema, so it must never point at the
 * database the application uses. This script reads TEST_DATABASE_URL, refuses
 * to touch the application database, and creates the test database when the
 * role is allowed to (CREATE DATABASE needs the CREATEDB privilege).
 */
const testUrl = process.env.TEST_DATABASE_URL ?? '';

const fail = (message: string): never => {
  console.error(`\n${message}\n`);
  process.exit(1);
};

if (!testUrl) {
  fail('Set TEST_DATABASE_URL in .env first (for example postgres://placenet:placenet@127.0.0.1:5432/placenet_test).');
}

const parsed = new URL(testUrl);
const appParsed = new URL(env.DATABASE_URL);
const database = parsed.pathname.replace(/^\//, '');

if (!database) fail('TEST_DATABASE_URL has no database name.');
if (database === appParsed.pathname.replace(/^\//, '') && parsed.host === appParsed.host) {
  fail(
    `Refusing to continue: TEST_DATABASE_URL points at "${database}", the same database the application uses.\n` +
      'The integration tests drop and recreate their target schema. Use a separate name such as placenet_test.',
  );
}

async function main(): Promise<void> {
  const client = new pg.Client({ connectionString: testUrl });
  try {
    await client.connect();
    console.log(`Database "${database}" already exists - nothing to do.`);
    return;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== '3D000') {
      console.error(`\nCould not connect to "${database}": ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
      return;
    }
  }

  // The database does not exist yet: connect to the maintenance database and
  // create it with the same credentials.
  const admin = new pg.Client({
    connectionString: testUrl.replace(/\/[^/]*$/, '/postgres'),
  });
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${database.replace(/"/g, '""')}"`);
    console.log(`Created database "${database}".`);
    console.log('\nNext: npm run test:api');
  } catch (error) {
    console.error(`\nCould not create "${database}": ${error instanceof Error ? error.message : String(error)}`);
    console.error(
      'Creating a database needs the CREATEDB privilege. Ask the database owner to run:\n' +
        `  CREATE DATABASE ${database} OWNER ${parsed.username};`,
    );
    process.exitCode = 1;
  } finally {
    await admin.end().catch(() => undefined);
  }
}

main()
  .catch((error: unknown) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => {
    // Nothing else holds a connection open.
  });
