import { db } from '../db/pool';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { iso } from '../lib/rows';
import { newId, normalizeCourseKey, nowIso } from '../lib/ids';
import type { CourseRecord } from '@placenet/shared';

export type CourseRow = CourseRecord;

interface CourseQueryRow {
  id: string;
  name: string;
  name_key: string;
  active: boolean;
  created_at: Date;
  updated_at: Date;
  usage_count: number;
}

// Courses are per institute: the same name may exist in two institutes, but one
// institute cannot hold it twice (unique on institute_id + name_key).
const COURSE_QUERY = `
  SELECT c.id, c.name, c.name_key, c.active, c.created_at, c.updated_at,
         ((SELECT count(*)::int FROM educations e WHERE e.course_id = c.id)
          + (SELECT count(*)::int FROM hiring_requests h WHERE h.criteria -> 'allowedCourseIds' ? c.id)) AS usage_count
    FROM courses c
   WHERE c.institute_id = $1
     AND ($2::text IS NULL OR c.id = $2)
     AND ($3::text IS NULL OR c.name_key = $3)
     AND ($4::text[] IS NULL OR c.id = ANY($4))
     AND ($5 = '' OR lower(c.name) LIKE '%' || lower($5) || '%')
     AND ($6 = false OR c.active = true)
   ORDER BY c.name ASC
`;

const toCourse = (row: CourseQueryRow): CourseRow => ({
  id: row.id,
  name: row.name,
  nameKey: row.name_key,
  active: row.active !== false,
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
  usageCount: row.usage_count ?? 0,
});

export const courseRepository = {
  async list(instituteId: string, params: { q: string; activeOnly: boolean }): Promise<CourseRow[]> {
    const rows = await db.query<CourseQueryRow>(COURSE_QUERY, [
      instituteId,
      null,
      null,
      null,
      params.q,
      params.activeOnly,
    ]);
    return rows.map(toCourse);
  },

  async findById(id: string, instituteId: string): Promise<CourseRow | null> {
    const rows = await db.query<CourseQueryRow>(COURSE_QUERY, [instituteId, id, null, null, '', false]);
    return rows[0] ? toCourse(rows[0]) : null;
  },

  async findByNameKey(nameKey: string, instituteId: string): Promise<CourseRow | null> {
    const rows = await db.query<CourseQueryRow>(COURSE_QUERY, [instituteId, null, nameKey, null, '', false]);
    return rows[0] ? toCourse(rows[0]) : null;
  },

  async findManyByIds(ids: string[], instituteId: string): Promise<CourseRow[]> {
    if (ids.length === 0) return [];
    const rows = await db.query<CourseQueryRow>(COURSE_QUERY, [instituteId, null, null, ids, '', false]);
    return rows.map(toCourse);
  },

  async create(name: string, instituteId: string): Promise<CourseRow> {
    const id = newId('crs');
    const now = nowIso();
    const nameKey = normalizeCourseKey(name);
    await db.execute(
      `INSERT INTO courses (id, institute_id, name, name_key, active, created_at, updated_at)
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
      params.push(normalizeCourseKey(changes.name));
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
      `UPDATE courses SET ${assignments.join(', ')} WHERE id = $1 AND institute_id = $2`,
      params,
    );
    if (changed === 0) return false;

    // Education records keep the course name they were saved with so a renamed
    // course still reads correctly in historical exports. Keep them in step.
    if (changes.name !== undefined) {
      await db.execute(
        `UPDATE educations e
            SET course_name = $3, updated_at = $4
          WHERE e.course_id = $1
            AND e.student_id IN (SELECT id FROM students WHERE institute_id = $2)`,
        [id, instituteId, changes.name, nowIso()],
      );
      // Cached evaluation rows carry the old name until they expire.
      invalidateEvaluation(instituteId);
    }
    return true;
  },

  async countAll(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM courses WHERE institute_id = $1',
      [instituteId],
    );
    return row?.total ?? 0;
  },
};
