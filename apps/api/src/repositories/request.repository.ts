import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { emptyCriteria } from '@placenet/shared';
import type { HiringRequest, JobCriteria, RequestGroup, RequestStatus, ReviewEvent, SkillOption } from '@placenet/shared';

export interface RequestInput {
  title: string;
  description: string;
  location: string | null;
  employmentType: string | null;
  registrationUrl: string;
  assessmentInstructions: string | null;
  criteria: JobCriteria;
}

interface RequestQueryRow {
  id: string;
  title: string;
  description: string;
  location: string | null;
  employment_type: string | null;
  registration_url: string;
  assessment_instructions: string | null;
  criteria: unknown;
  status: RequestStatus;
  recruiter_id: string;
  institute_id: string;
  submitted_at: Date | null;
  reviewed_at: Date | null;
  review_note: string | null;
  closed_at: Date | null;
  closure_requested_by: 'RECRUITER' | 'INSTITUTE' | null;
  closure_requested_at: Date | null;
  shortlist_dispatched_at: Date | null;
  created_at: Date;
  updated_at: Date;
  recruiter_name: string | null;
  institute_name: string | null;
  recruiter_deleted: boolean;
  institute_deleted: boolean;
  shortlist_count: number;
  events: ReviewEvent[] | null;
}

const ACTIVE_STATUSES: RequestStatus[] = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED'];
const CLOSED_STATUSES: RequestStatus[] = ['REJECTED', 'CLOSED'];

const groupFilter = (group: RequestGroup | null): RequestStatus[] | null => {
  if (group === 'ACTIVE') return ACTIVE_STATUSES;
  if (group === 'CLOSED') return CLOSED_STATUSES;
  return null;
};

const parseCriteria = (value: unknown): JobCriteria => {
  if (!value || typeof value !== 'object') return emptyCriteria();
  return { ...emptyCriteria(), ...(value as Partial<JobCriteria>) };
};

/**
 * A deleted or scheduled recruiter/institute still appears in historical lists;
 * the names come back as null and the `*Deleted` flags tell the UI to show the
 * "no longer exists" notice.
 */
const REQUEST_SELECT = `
  SELECT h.id, h.title, h.description, h.location, h.employment_type, h.registration_url,
         h.assessment_instructions, h.criteria, h.status, h.recruiter_id, h.institute_id,
         h.submitted_at, h.reviewed_at, h.review_note, h.closed_at, h.closure_requested_by,
         h.closure_requested_at, h.shortlist_dispatched_at, h.created_at, h.updated_at,
         CASE WHEN rec.deleted_at IS NOT NULL OR ra.deletion_scheduled_at IS NOT NULL
              THEN NULL ELSE rec.company_name END AS recruiter_name,
         CASE WHEN i.deleted_at IS NOT NULL OR i.deletion_scheduled_at IS NOT NULL
              THEN NULL ELSE i.name END AS institute_name,
         (rec.deleted_at IS NOT NULL OR ra.deletion_scheduled_at IS NOT NULL) AS recruiter_deleted,
         (i.deleted_at IS NOT NULL OR i.deletion_scheduled_at IS NOT NULL) AS institute_deleted,
         (SELECT count(*)::int FROM shortlists sl WHERE sl.request_id = h.id) AS shortlist_count,
         ev.events
    FROM hiring_requests h
    JOIN recruiters rec ON rec.id = h.recruiter_id
    LEFT JOIN accounts ra ON ra.id = rec.account_id
    JOIN institutes i ON i.id = h.institute_id
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object(
               'id', e.id, 'action', e.action, 'fromStatus', e.from_status, 'toStatus', e.to_status,
               'note', e.note, 'actorRole', e.actor_role, 'actorId', e.actor_id, 'at', e.at
             ) ORDER BY e.at DESC) AS events
        FROM review_events e
       WHERE e.request_id = h.id
    ) ev ON true
`;

const toRequest = (row: RequestQueryRow, skills: SkillOption[]): HiringRequest => ({
  id: row.id,
  title: row.title,
  description: row.description,
  location: row.location ?? null,
  employmentType: (row.employment_type ?? null) as HiringRequest['employmentType'],
  registrationUrl: row.registration_url,
  assessmentInstructions: row.assessment_instructions ?? null,
  criteria: parseCriteria(row.criteria),
  skills,
  status: row.status,
  recruiterId: row.recruiter_id,
  recruiterName: row.recruiter_name ?? null,
  recruiterDeleted: Boolean(row.recruiter_deleted),
  instituteId: row.institute_id,
  instituteName: row.institute_name ?? null,
  instituteDeleted: Boolean(row.institute_deleted),
  submittedAt: iso(row.submitted_at),
  reviewedAt: iso(row.reviewed_at),
  reviewNote: row.review_note ?? null,
  closedAt: iso(row.closed_at),
  closureRequestedBy: row.closure_requested_by ?? null,
  closureRequestedAt: iso(row.closure_requested_at),
  shortlistCount: row.shortlist_count ?? 0,
  dispatchedAt: iso(row.shortlist_dispatched_at),
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
  channels: [],
  reviewEvents: (row.events ?? []).map((event) => ({
    ...event,
    at: iso(event.at as unknown as Date) as string,
  })),
});

async function skillsFor(requestIds: string[]): Promise<Map<string, SkillOption[]>> {
  if (requestIds.length === 0) return new Map();
  const rows = await db.query<{ request_id: string; id: string; name: string }>(
    `SELECT rs.request_id, s.id, s.name
       FROM request_skills rs
       JOIN skills s ON s.id = rs.skill_id
      WHERE rs.request_id = ANY($1::text[])
      ORDER BY s.name ASC`,
    [requestIds],
  );
  const map = new Map<string, SkillOption[]>();
  for (const row of rows) {
    const list = map.get(row.request_id) ?? [];
    list.push({ id: row.id, name: row.name });
    map.set(row.request_id, list);
  }
  return map;
}

type SkillWriter = { execute: (sql: string, params?: unknown[]) => Promise<number> };

async function replaceSkills(tx: SkillWriter, requestId: string, skillIds: string[]): Promise<void> {
  await tx.execute('DELETE FROM request_skills WHERE request_id = $1', [requestId]);
  if (skillIds.length === 0) return;
  await tx.execute(
    `INSERT INTO request_skills (request_id, skill_id)
     SELECT $1, s.id FROM skills s WHERE s.id = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [requestId, [...new Set(skillIds)]],
  );
}

/** Maps rows and attaches the skill list in one extra query for the whole page. */
async function attachSkills(rows: RequestQueryRow[]): Promise<HiringRequest[]> {
  const map = await skillsFor(rows.map((row) => row.id));
  return rows.map((row) => toRequest(row, map.get(row.id) ?? []));
}

export const requestRepository = {
  async create(input: {
    recruiterId: string;
    instituteId: string;
    data: RequestInput;
    skillIds: string[];
    status: RequestStatus;
  }): Promise<string> {
    const requestId = newId('req');
    const now = nowIso();
    const submittedAt = input.status === 'SUBMITTED' ? now : null;

    await withTransaction(async (tx) => {
      const target = await tx.queryOne<{ recruiter_id: string | null; institute_id: string | null }>(
        `SELECT (SELECT r.id FROM recruiters r JOIN accounts a ON a.id = r.account_id
                  WHERE r.id = $1 AND r.deleted_at IS NULL AND a.deletion_scheduled_at IS NULL) AS recruiter_id,
                (SELECT id FROM institutes WHERE id = $2 AND active = true AND deleted_at IS NULL
                  AND deletion_scheduled_at IS NULL) AS institute_id`,
        [input.recruiterId, input.instituteId],
      );
      if (!target?.recruiter_id || !target.institute_id) {
        throw new Error('Recruiter or institute not found');
      }

      await tx.execute(
        `INSERT INTO hiring_requests (id, recruiter_id, institute_id, title, description, location,
                                      employment_type, registration_url, assessment_instructions, criteria,
                                      status, submitted_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $13)`,
        [
          requestId,
          input.recruiterId,
          input.instituteId,
          input.data.title,
          input.data.description,
          input.data.location,
          input.data.employmentType,
          input.data.registrationUrl,
          input.data.assessmentInstructions,
          JSON.stringify(input.data.criteria),
          input.status,
          submittedAt,
          now,
        ],
      );
      await replaceSkills(tx, requestId, input.skillIds);
    });

    return requestId;
  },

  /** Saves edits. Submitting afterwards is a separate, explicit step. */
  async update(input: { requestId: string; recruiterId: string; data: RequestInput; skillIds: string[] }): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      const owned = await tx.queryOne<{ status: RequestStatus }>(
        'SELECT status FROM hiring_requests WHERE id = $1 AND recruiter_id = $2 FOR UPDATE',
        [input.requestId, input.recruiterId],
      );
      if (!owned) throw new Error("We couldn't find that request.");

      await tx.execute(
        `UPDATE hiring_requests
            SET title = $2, description = $3, location = $4, employment_type = $5, registration_url = $6,
                assessment_instructions = $7, criteria = $8::jsonb, updated_at = $9
          WHERE id = $1`,
        [
          input.requestId,
          input.data.title,
          input.data.description,
          input.data.location,
          input.data.employmentType,
          input.data.registrationUrl,
          input.data.assessmentInstructions,
          JSON.stringify(input.data.criteria),
          now,
        ],
      );
      await replaceSkills(tx, input.requestId, input.skillIds);
    });
  },

  async submit(input: { requestId: string; recruiterId: string; previousStatus: RequestStatus }): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      const changed = await tx.execute(
        `UPDATE hiring_requests
            SET status = 'SUBMITTED', submitted_at = $3, updated_at = $3,
                review_note = NULL, reviewed_at = NULL
          WHERE id = $1 AND recruiter_id = $2
            AND status IN ('DRAFT', 'CHANGES_REQUESTED')`,
        [input.requestId, input.recruiterId, now],
      );
      if (changed === 0) return;

      await tx.execute(
        `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
         VALUES ($1, $2, 'REQUEST_SUBMITTED', $3, 'SUBMITTED', NULL, 'RECRUITER', $4, $5)`,
        [newId('rev'), input.requestId, input.previousStatus, input.recruiterId, now],
      );
    });
  },

  async review(input: {
    requestId: string;
    instituteId: string;
    adminId: string;
    status: RequestStatus;
    previousStatus: RequestStatus;
    action: string;
    note: string | null;
  }): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      await tx.execute(
        `UPDATE hiring_requests
            SET status = $3, review_note = $4, reviewed_at = $5, reviewed_by_admin_id = $6, updated_at = $5,
                closed_at = CASE WHEN $3 IN ('REJECTED', 'CLOSED') THEN $5 ELSE closed_at END
          WHERE id = $1 AND institute_id = $2`,
        [input.requestId, input.instituteId, input.status, input.note, now, input.adminId],
      );
      await tx.execute(
        `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
         VALUES ($1, $2, $3, $4, $5, $6, 'INSTITUTE_ADMIN', $7, $8)`,
        [newId('rev'), input.requestId, input.action, input.previousStatus, input.status, input.note, input.adminId, now],
      );
    });
  },

  /** One side asks to close an approved request. The other has to agree. */
  async requestClosure(requestId: string, side: 'RECRUITER' | 'INSTITUTE'): Promise<boolean> {
    const changed = await db.execute(
      `UPDATE hiring_requests
          SET closure_requested_by = $2, closure_requested_at = $3, updated_at = $3
        WHERE id = $1 AND status = 'APPROVED' AND closure_requested_by IS NULL`,
      [requestId, side, nowIso()],
    );
    return changed > 0;
  },

  /** The other side answers. Approval closes the request for good. */
  async resolveClosure(input: {
    requestId: string;
    side: 'RECRUITER' | 'INSTITUTE';
    approve: boolean;
    actorId: string;
  }): Promise<{ closed: boolean }> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const row = await tx.queryOne<{ status: RequestStatus; closure_requested_by: string | null }>(
        'SELECT status, closure_requested_by FROM hiring_requests WHERE id = $1 FOR UPDATE',
        [input.requestId],
      );
      if (!row || row.status !== 'APPROVED' || !row.closure_requested_by || row.closure_requested_by === input.side) {
        return { closed: false };
      }

      if (input.approve) {
        await tx.execute(
          `UPDATE hiring_requests
              SET status = 'CLOSED', closed_at = $2, updated_at = $2,
                  closure_requested_by = NULL, closure_requested_at = NULL
            WHERE id = $1`,
          [input.requestId, now],
        );
        await tx.execute(
          `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
           VALUES ($1, $2, 'REQUEST_CLOSED', 'APPROVED', 'CLOSED', NULL, $3, $4, $5)`,
          [newId('rev'), input.requestId, input.side === 'RECRUITER' ? 'RECRUITER' : 'INSTITUTE_ADMIN', input.actorId, now],
        );
        return { closed: true };
      }

      await tx.execute(
        `UPDATE hiring_requests
            SET closure_requested_by = NULL, closure_requested_at = NULL, updated_at = $2
          WHERE id = $1`,
        [input.requestId, now],
      );
      return { closed: false };
    });
  },

  async getForRecruiter(requestId: string, recruiterId: string): Promise<HiringRequest | null> {
    const row = await db.queryOne<RequestQueryRow>(`${REQUEST_SELECT} WHERE h.id = $1 AND h.recruiter_id = $2`, [
      requestId,
      recruiterId,
    ]);
    if (!row) return null;
    const skills = (await skillsFor([requestId])).get(requestId) ?? [];
    return toRequest(row, skills);
  },

  async getForInstitute(requestId: string, instituteId: string): Promise<HiringRequest | null> {
    const row = await db.queryOne<RequestQueryRow>(
      `${REQUEST_SELECT} WHERE h.id = $1 AND h.institute_id = $2 AND h.status <> 'DRAFT'`,
      [requestId, instituteId],
    );
    if (!row) return null;
    const skills = (await skillsFor([requestId])).get(requestId) ?? [];
    return toRequest(row, skills);
  },

  /** A student can only see a request they were shortlisted for. */
  async getForStudent(requestId: string, studentId: string, instituteId: string): Promise<HiringRequest | null> {
    const row = await db.queryOne<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.id = $1 AND h.institute_id = $2
          AND EXISTS (
            SELECT 1 FROM shortlists sl
             WHERE sl.request_id = h.id AND sl.student_id = $3 AND sl.status = 'DISPATCHED'
          )`,
      [requestId, instituteId, studentId],
    );
    if (!row) return null;
    const skills = (await skillsFor([requestId])).get(requestId) ?? [];
    return toRequest(row, skills);
  },

  async listForRecruiter(recruiterId: string, group: RequestGroup | null): Promise<HiringRequest[]> {
    const rows = await db.query<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.recruiter_id = $1
          AND ($2::text[] IS NULL OR h.status = ANY($2::text[]))
        ORDER BY h.updated_at DESC`,
      [recruiterId, groupFilter(group)],
    );
    return attachSkills(rows);
  },

  async listForInstitute(instituteId: string, group: RequestGroup | null, q = ''): Promise<HiringRequest[]> {
    const rows = await db.query<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.institute_id = $1
          AND h.status <> 'DRAFT'
          AND ($2::text[] IS NULL OR h.status = ANY($2::text[]))
          AND ($3 = '' OR lower(h.title) LIKE '%' || lower($3) || '%'
               OR lower(rec.company_name) LIKE '%' || lower($3) || '%')
        ORDER BY h.updated_at DESC`,
      [instituteId, groupFilter(group), q],
    );
    return attachSkills(rows);
  },

  async listForStudent(studentId: string, instituteId: string, group: RequestGroup | null): Promise<HiringRequest[]> {
    const rows = await db.query<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.institute_id = $1
          AND ($2::text[] IS NULL OR h.status = ANY($2::text[]))
          AND EXISTS (
            SELECT 1 FROM shortlists sl
             WHERE sl.request_id = h.id AND sl.student_id = $3 AND sl.status = 'DISPATCHED'
          )
        ORDER BY h.updated_at DESC`,
      [instituteId, groupFilter(group), studentId],
    );
    return attachSkills(rows);
  },

  async countForInstitute(instituteId: string, status: RequestStatus): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM hiring_requests WHERE institute_id = $1 AND status = $2',
      [instituteId, status],
    );
    return row?.total ?? 0;
  },

  async countActiveForInstitute(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM hiring_requests WHERE institute_id = $1 AND status = ANY($2::text[])',
      [instituteId, ACTIVE_STATUSES],
    );
    return row?.total ?? 0;
  },

  async countForRecruiter(recruiterId: string, status: RequestStatus): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM hiring_requests WHERE recruiter_id = $1 AND status = $2',
      [recruiterId, status],
    );
    return row?.total ?? 0;
  },

  async deleteDraft(requestId: string, recruiterId: string): Promise<boolean> {
    const changed = await db.execute(
      "DELETE FROM hiring_requests WHERE id = $1 AND recruiter_id = $2 AND status = 'DRAFT'",
      [requestId, recruiterId],
    );
    return changed > 0;
  },

  /** Marks the moment the shortlist went out, for the request header. */
  async markDispatched(requestId: string): Promise<void> {
    await db.execute(
      'UPDATE hiring_requests SET shortlist_dispatched_at = $2, updated_at = $2 WHERE id = $1 AND shortlist_dispatched_at IS NULL',
      [requestId, nowIso()],
    );
  },

  /** Used by the deletion service when one side disappears. */
  async closeOpenRequests(owner: { column: 'recruiter_id' | 'institute_id'; value: string }, note: string): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      const open = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM hiring_requests
          WHERE ${owner.column} = $1 AND status = ANY($2::text[])
          FOR UPDATE`,
        [owner.value, ACTIVE_STATUSES.filter((status) => status !== 'DRAFT')],
      );
      for (const request of open) {
        await tx.execute(
          `UPDATE hiring_requests
              SET status = 'REJECTED', review_note = $2, reviewed_at = $3, updated_at = $3, closed_at = $3
            WHERE id = $1`,
          [request.id, note, now],
        );
        await tx.execute(
          `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
           VALUES ($1, $2, 'REQUEST_REJECTED', $3, 'REJECTED', $4, 'SYSTEM', NULL, $5)`,
          [newId('rev'), request.id, request.status, note, now],
        );
      }
    });
  },
};
