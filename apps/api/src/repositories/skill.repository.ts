import { db } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, normalizeSkillKey, nowIso } from '../lib/ids';
import type { SkillRecord } from '@placenet/shared';

export type SkillRow = SkillRecord;

interface SkillQueryRow {
  id: string;
  name: string;
  name_key: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
  usage_count: number;
}

// Skills are per institute: the same name may exist in two institutes, but a
// single institute cannot hold it twice (unique on institute_id + name_key).
const SKILL_QUERY = `
  SELECT k.id, k.name, k.name_key, k.active, k.created_at, k.updated_at,
         ((SELECT count(*)::int FROM student_skills sk WHERE sk.skill_id = k.id)
          + (SELECT count(*)::int FROM job_roles j
              WHERE j.criteria -> 'requiredSkillIds' ? k.id OR j.criteria -> 'optionalSkillIds' ? k.id)) AS usage_count
    FROM skills k
   WHERE k.institute_id = $1
     AND ($2::text IS NULL OR k.id = $2)
     AND ($3::text IS NULL OR k.name_key = $3)
     AND ($4::text[] IS NULL OR k.id = ANY($4))
     AND ($5 = '' OR lower(k.name) LIKE '%' || lower($5) || '%')
     AND ($6 = false OR k.active = true)
   ORDER BY k.name ASC
`;

const toSkill = (row: SkillQueryRow): SkillRow => ({
  id: row.id,
  name: row.name,
  nameKey: row.name_key,
  active: row.active !== false,
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
  usageCount: row.usage_count ?? 0,
});

export const skillRepository = {
  async list(instituteId: string, params: { q: string; activeOnly: boolean }): Promise<SkillRow[]> {
    const rows = await db.query<SkillQueryRow>(SKILL_QUERY, [instituteId, null, null, null, params.q, params.activeOnly]);
    return rows.map(toSkill);
  },

  async findById(id: string, instituteId: string): Promise<SkillRow | null> {
    const rows = await db.query<SkillQueryRow>(SKILL_QUERY, [instituteId, id, null, null, '', false]);
    return rows[0] ? toSkill(rows[0]) : null;
  },

  async findByNameKey(nameKey: string, instituteId: string): Promise<SkillRow | null> {
    const rows = await db.query<SkillQueryRow>(SKILL_QUERY, [instituteId, null, nameKey, null, '', false]);
    return rows[0] ? toSkill(rows[0]) : null;
  },

  async findManyByIds(ids: string[], instituteId: string): Promise<SkillRow[]> {
    if (ids.length === 0) return [];
    const rows = await db.query<SkillQueryRow>(SKILL_QUERY, [instituteId, null, null, ids, '', false]);
    return rows.map(toSkill);
  },

  async create(name: string, instituteId: string): Promise<SkillRow> {
    const id = newId('skl');
    const now = nowIso();
    const nameKey = normalizeSkillKey(name);
    await db.execute(
      `INSERT INTO skills (id, institute_id, name, name_key, active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, true, $5, $5)`,
      [id, instituteId, name, nameKey, now],
    );
    return { id, name, nameKey, active: true, createdAt: now, updatedAt: now, usageCount: 0 };
  },

  async update(id: string, instituteId: string, changes: { name?: string; active?: boolean }): Promise<boolean> {
    const params: unknown[] = [id, instituteId];
    const assignments: string[] = [];
    if (changes.name !== undefined) {
      params.push(changes.name);
      assignments.push(`name = $${params.length}`);
      params.push(normalizeSkillKey(changes.name));
      assignments.push(`name_key = $${params.length}`);
    }
    if (changes.active !== undefined) {
      params.push(changes.active);
      assignments.push(`active = $${params.length}`);
    }
    if (assignments.length === 0) return false;
    params.push(nowIso());
    assignments.push(`updated_at = $${params.length}`);

    const changed = await db.execute(
      `UPDATE skills SET ${assignments.join(', ')} WHERE id = $1 AND institute_id = $2`,
      params,
    );
    return changed > 0;
  },

  async countAll(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM skills WHERE institute_id = $1',
      [instituteId],
    );
    return row?.total ?? 0;
  },
};
