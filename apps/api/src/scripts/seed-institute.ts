import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { env } from '../config/env';
import { closePool, currentDatabaseUrl, verifyConnectivity } from '../db/pool';
import { runMigrations } from '../db/migrate';
import { instituteRepository } from '../repositories/institute.repository';
import { courseRepository } from '../repositories/course.repository';
import { skillRepository } from '../repositories/skill.repository';
import { accountRepository } from '../repositories/account.repository';
import { findInstitution } from '../data/aishe';
import { hashPassword } from '../lib/password';

/** A small starter catalogue so a freshly seeded demo institute is usable. */
const STARTER_COURSES = ['B.Tech Computer Science', 'B.Tech Information Technology', 'B.Com', 'B.Sc Mathematics'];

/**
 * The global catalogue lives in Skills.txt at the repository root, one skill
 * per line, numbered. Seeding reads it directly so the file stays the single
 * source of truth.
 */
function readSkillCatalogue(): string[] {
  const raw = readFileSync(resolve(env.repoRoot, 'Skills.txt'), 'utf8');
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter((line) => line.length > 0);
}

/**
 * Development / recovery seeding.
 *
 * This is NOT the normal way to register an institute — the public flow
 * (pick your institute → verify your email → request → Placenet admin
 * approval → first-login setup) is. This command exists so a developer can
 * create a known, already-set-up account on a fresh local database, and so an
 * operator can recover access if an administrator is locked out.
 *
 *   SEED_AISHE_CODE=C-6560 SEED_ADMIN_EMAIL=you@example.com \
 *   SEED_ADMIN_PASSWORD='...' npm run db:seed -- --confirm=placenet
 */
async function main(): Promise<number> {
  const database = new URL(currentDatabaseUrl()).pathname.replace(/^\//, '');
  const arg = process.argv.find((value) => value.startsWith('--confirm='));
  const supplied = arg ? arg.slice('--confirm='.length) : '';

  if (supplied !== database) {
    console.error('Refusing to seed without an exact database confirmation.');
    console.error(`Re-run with: npm run db:seed -- --confirm=${database}`);
    return 1;
  }

  const aisheCode = process.env.SEED_AISHE_CODE?.trim();
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const username = (process.env.SEED_ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
  const fullName = (process.env.SEED_ADMIN_NAME ?? 'Placement Administrator').trim();

  if (!aisheCode || !email || !password) {
    console.error('SEED_AISHE_CODE, SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are required.');
    return 1;
  }
  if (password.length < 8) {
    console.error('SEED_ADMIN_PASSWORD must be at least 8 characters.');
    return 1;
  }

  await verifyConnectivity();
  await runMigrations();

  const institution = findInstitution(aisheCode);
  if (!institution) {
    console.error(`AISHE code ${aisheCode} is not in the dataset.`);
    return 1;
  }

  const existing = await instituteRepository.findByAisheCode(institution.aisheCode);
  if (existing) {
    console.error(`${institution.name} is already seeded (${existing.id}). Nothing changed.`);
    return 1;
  }

  const created = await instituteRepository.createWithAdmin(
    {
      aisheCode: institution.aisheCode,
      name: institution.name,
      state: institution.state,
      district: institution.district,
      website: null,
      contactEmail: email,
      contactPhone: null,
    },
    { email, passwordHash: await hashPassword(password) },
  );

  if (!created) {
    console.error('Could not create the institute (AISHE code or email already used).');
    return 1;
  }

  // A seeded administrator is ready to use: it does not go through the
  // first-login setup, which exists for people who registered themselves.
  await accountRepository.completeInstituteAdminSetup(created.adminId, { username, fullName });
  await instituteRepository.setScoring(created.instituteId, 'PERCENTAGE', null);

  for (const name of STARTER_COURSES) {
    await courseRepository.create(name, created.instituteId);
  }

  // The catalogue is global: seed it once, whichever institute is created first.
  let skillCount = await skillRepository.countAll();
  if (skillCount === 0) {
    for (const name of readSkillCatalogue()) {
      await skillRepository.create(name);
    }
    skillCount = await skillRepository.countAll();
  }

  console.log('\nSeeded institute:');
  console.log(`  ${institution.name}`);
  console.log(`  AISHE:    ${institution.aisheCode} (${institution.district}, ${institution.state})`);
  console.log(`  Admin:    ${username} / ${email}`);
  console.log(`  Catalogue: ${STARTER_COURSES.length} courses, ${skillCount} global skills`);
  console.log('\nThis is a development shortcut. Real institutes register through the public flow.');
  return 0;
}

main()
  .then(async (code) => {
    await closePool();
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
    await closePool();
    process.exit(1);
  });
