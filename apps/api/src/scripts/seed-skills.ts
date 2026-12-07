import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { env } from '../config/env';
import { closePool, verifyConnectivity } from '../db/pool';
import { runMigrations } from '../db/migrate';
import { skillRepository } from '../repositories/skill.repository';

/**
 * Loads the global skill catalogue from Skills.txt.
 *
 * This is the only thing a production database needs beyond the schema: every
 * student and recruiter picks from this list. Running it twice is harmless —
 * names are unique and existing rows are left alone.
 */
async function main(): Promise<number> {
  await verifyConnectivity();
  await runMigrations();

  const raw = readFileSync(resolve(env.repoRoot, 'Skills.txt'), 'utf8');
  const names = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter((line) => line.length > 0);

  if (names.length === 0) {
    console.error('Skills.txt is empty. Nothing was loaded.');
    return 1;
  }

  const before = await skillRepository.countAll();
  for (const name of names) {
    await skillRepository.create(name);
  }
  const after = await skillRepository.countAll();

  console.log(`Skills in Skills.txt: ${names.length}`);
  console.log(`Added:               ${after - before}`);
  console.log(`Catalogue size:      ${after}`);
  return 0;
}

main()
  .then(async (code) => {
    await closePool();
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(`Skill import failed: ${error instanceof Error ? error.message : String(error)}`);
    await closePool();
    process.exit(1);
  });
