import { db } from '../db/pool';
import { newId, normalizeSkillKey, nowIso } from '../lib/ids';
import type { SkillOption } from '@placenet/shared';

export interface SkillRow extends SkillOption {
  nameKey: string;
  createdAt: string;
}

/**
 * The global skill catalogue. One list for the whole platform: students pick
 * their own skills from it, recruiters pick the ones a request asks for, and
 * institutes no longer define anything. It is seeded from Skills.txt.
 */
export const skillRepository = {
  async list(q = '', limit = 200): Promise<SkillOption[]> {
    return db.query<{ id: string; name: string }>(
      `SELECT id, name
         FROM skills
        WHERE ($1 = '' OR lower(name) LIKE '%' || lower($1) || '%')
        ORDER BY name ASC
        LIMIT $2`,
      [q.trim(), limit],
    );
  },

  async findManyByIds(ids: string[]): Promise<SkillRow[]> {
    if (ids.length === 0) return [];
    const rows = await db.query<{ id: string; name: string; name_key: string; created_at: Date }>(
      'SELECT id, name, name_key, created_at FROM skills WHERE id = ANY($1::text[]) ORDER BY name ASC',
      [ids],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      nameKey: row.name_key,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  },

  async findByNames(names: string[]): Promise<SkillRow[]> {
    if (names.length === 0) return [];
    const rows = await db.query<{ id: string; name: string; name_key: string; created_at: Date }>(
      'SELECT id, name, name_key, created_at FROM skills WHERE name_key = ANY($1::text[])',
      [names.map(normalizeSkillKey)],
    );
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      nameKey: row.name_key,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  },

  async countAll(): Promise<number> {
    const row = await db.queryOne<{ total: number }>('SELECT count(*)::int AS total FROM skills');
    return row?.total ?? 0;
  },

  /** Seeding only: the catalogue is fixed at deployment time. */
  async create(name: string): Promise<SkillOption> {
    const id = newId('skl');
    const row = await db.queryOne<{ id: string; name: string }>(
      `INSERT INTO skills (id, name, name_key, created_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (name_key) DO UPDATE SET name = skills.name
       RETURNING id, name`,
      [id, name.trim(), normalizeSkillKey(name), nowIso()],
    );
    return row ?? { id, name: name.trim() };
  },
};
