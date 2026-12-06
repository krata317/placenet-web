import { closePool, currentDatabaseUrl, db, verifyConnectivity } from '../db/pool';
import { institutionCount } from '../data/aishe';

async function main(): Promise<void> {
  const url = new URL(currentDatabaseUrl());
  console.log(`Host:     ${url.host}`);
  console.log(`Database: ${url.pathname.replace(/^\//, '')}`);
  console.log(`User:     ${url.username}`);

  try {
    await verifyConnectivity();
  } catch (error) {
    console.error('\nConnection failed. Is the PostgreSQL service running and DATABASE_URL correct?');
    console.error(`Details: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    return;
  }

  const version = await db.queryOne<{ version: string }>("SELECT current_setting('server_version') AS version");
  console.log(`\nConnected. PostgreSQL ${version?.version ?? 'unknown'}`);

  const counts = await db.queryOne<{
    institutes: number;
    admins: number;
    recruiters: number;
    students: number;
    skills: number;
    requests: number;
    roles: number;
    notifications: number;
    pending: number;
  }>(
    `SELECT (SELECT count(*)::int FROM institutes WHERE deleted_at IS NULL) AS institutes,
            (SELECT count(*)::int FROM institute_admins) AS admins,
            (SELECT count(*)::int FROM recruiters WHERE deleted_at IS NULL) AS recruiters,
            (SELECT count(*)::int FROM students WHERE deleted_at IS NULL) AS students,
            (SELECT count(*)::int FROM skills) AS skills,
            (SELECT count(*)::int FROM hiring_requests) AS requests,
            (SELECT count(*)::int FROM job_roles) AS roles,
            (SELECT count(*)::int FROM shortlists WHERE notification_created_at IS NOT NULL) AS notifications,
            (SELECT count(*)::int FROM pending_registrations) AS pending`,
  );

  console.log('\nCurrent data:');
  console.log(`  Institutes:          ${counts?.institutes ?? 0}`);
  console.log(`  Institute admins:    ${counts?.admins ?? 0}`);
  console.log(`  Recruiters:          ${counts?.recruiters ?? 0}`);
  console.log(`  Students:            ${counts?.students ?? 0}`);
  console.log(`  Skills:              ${counts?.skills ?? 0}`);
  console.log(`  Hiring requests:     ${counts?.requests ?? 0}`);
  console.log(`  Job roles:           ${counts?.roles ?? 0}`);
  console.log(`  Notifications:       ${counts?.notifications ?? 0}`);
  console.log(`  Pending sign-ups:    ${counts?.pending ?? 0}`);

  const institutes = await db.query<{
    name: string;
    aishe_code: string;
    state: string;
    active: boolean;
    students: number;
    admins: number;
    requests: number;
  }>(
    `SELECT i.name, i.aishe_code, i.state, i.active,
            (SELECT count(*)::int FROM students s WHERE s.institute_id = i.id AND s.deleted_at IS NULL) AS students,
            (SELECT count(*)::int FROM institute_admins ia WHERE ia.institute_id = i.id) AS admins,
            (SELECT count(*)::int FROM hiring_requests h WHERE h.institute_id = i.id) AS requests
       FROM institutes i
      WHERE i.deleted_at IS NULL
      ORDER BY lower(i.name) ASC`,
  );

  if (institutes.length > 0) {
    console.log('\nInstitutes:');
    for (const institute of institutes) {
      const state = institute.active === false ? 'inactive' : 'active';
      console.log(
        `  ${institute.name} [${institute.aishe_code}] — ${state} · ${institute.students} student(s) · ${institute.admins} admin(s) · ${institute.requests} request(s)`,
      );
    }
  } else {
    console.log('\nNo institutes yet. Register one through the UI, or run: npm run db:seed -- --confirm=' + url.pathname.replace(/^\//, ''));
  }

  console.log(`\nAISHE directory loaded: ${institutionCount()} institutions available for lookup.`);
}

main()
  .catch((error: unknown) => {
    console.error(`Check failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
