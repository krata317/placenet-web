import { readOne, readQuery, writeQuery } from '../db/neo4j';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { newId, normalizeCourseKey, nowIso } from '../lib/ids';
import type { CourseRecord } from '@placenet/shared';

export type CourseRow = CourseRecord;

interface CourseQueryRow {
  course: Omit<CourseRecord, 'usageCount'>;
  usageCount: number;
}

// Courses are per institute, exactly like skills: the same name may exist in
// two institutes, but one institute cannot hold it twice (composite constraint).
const COURSE_QUERY = `MATCH (c:Course {instituteId: $instituteId})
WHERE ($id IS NULL OR c.id = $id)
  AND ($nameKey IS NULL OR c.nameKey = $nameKey)
  AND ($ids IS NULL OR c.id IN $ids)
  AND ($q = '' OR toLower(c.name) CONTAINS $q)
  AND ($activeOnly = false OR c.active = true)
CALL {
  WITH c
  OPTIONAL MATCH (:Education)-[er:OF_COURSE]->(c)
  RETURN count(er) AS studentCount
}
CALL {
  WITH c
  OPTIONAL MATCH (:JobRole)-[jr:ELIGIBLE_FOR_COURSE]->(c)
  RETURN count(jr) AS roleCount
}
RETURN c { .id, .name, .nameKey, .active, .createdAt, .updatedAt } AS course,
       (studentCount + roleCount) AS usageCount
ORDER BY c.name ASC`;

const defaults = { id: null, nameKey: null, ids: null, q: '', activeOnly: false };

const mapRows = (rows: CourseQueryRow[]): CourseRow[] => rows.map((row) => ({ ...row.course, usageCount: row.usageCount }));

export const courseRepository = {
  async list(instituteId: string, params: { q: string; activeOnly: boolean }): Promise<CourseRow[]> {
    const rows = await readQuery<CourseQueryRow>(COURSE_QUERY, {
      ...defaults,
      instituteId,
      q: params.q,
      activeOnly: params.activeOnly,
    });
    return mapRows(rows);
  },

  async findById(id: string, instituteId: string): Promise<CourseRow | null> {
    const rows = await readQuery<CourseQueryRow>(COURSE_QUERY, { ...defaults, instituteId, id });
    return mapRows(rows)[0] ?? null;
  },

  async findByNameKey(nameKey: string, instituteId: string): Promise<CourseRow | null> {
    const rows = await readQuery<CourseQueryRow>(COURSE_QUERY, { ...defaults, instituteId, nameKey });
    return mapRows(rows)[0] ?? null;
  },

  async findManyByIds(ids: string[], instituteId: string): Promise<CourseRow[]> {
    if (ids.length === 0) return [];
    const rows = await readQuery<CourseQueryRow>(COURSE_QUERY, { ...defaults, instituteId, ids });
    return mapRows(rows);
  },

  async create(name: string, instituteId: string): Promise<CourseRow> {
    const id = newId('crs');
    const now = nowIso();
    const nameKey = normalizeCourseKey(name);
    await writeQuery(
      `MATCH (institute:Institute {id: $instituteId})
       CREATE (c:Course {
         id: $id, name: $name, nameKey: $nameKey, instituteId: $instituteId,
         active: true, createdAt: $now, updatedAt: $now
       })
       CREATE (c)-[:BELONGS_TO]->(institute)`,
      { id, name, nameKey, instituteId, now },
    );
    return { id, name, nameKey, active: true, createdAt: now, updatedAt: now, usageCount: 0 };
  },

  async update(id: string, instituteId: string, changes: { name?: string; active?: boolean }): Promise<boolean> {
    const props: Record<string, unknown> = {};
    if (changes.name !== undefined) {
      props.name = changes.name;
      props.nameKey = normalizeCourseKey(changes.name);
    }
    if (changes.active !== undefined) props.active = changes.active;
    if (Object.keys(props).length === 0) return false;
    const now = nowIso();
    const rows = await writeQuery<{ id: string }>(
      'MATCH (c:Course {id: $id, instituteId: $instituteId}) SET c += $props, c.updatedAt = $now RETURN c.id AS id',
      { id, instituteId, props, now },
    );
    if (rows.length === 0) return false;

    // Education records keep the course name they were saved with so a renamed
    // course still reads correctly in historical exports. Keep them in step.
    if (changes.name !== undefined) {
      await writeQuery(
        `MATCH (e:Education {courseId: $id, instituteId: $instituteId})
         SET e.courseName = $name, e.updatedAt = $now`,
        { id, instituteId, name: changes.name, now },
      );
      // Cached evaluation rows carry the old name until they expire.
      invalidateEvaluation(instituteId);
    }
    return true;
  },

  async countAll(instituteId: string): Promise<number> {
    const row = await readOne<{ total: number }>('MATCH (c:Course {instituteId: $instituteId}) RETURN count(c) AS total', { instituteId });
    return row?.total ?? 0;
  },
};
