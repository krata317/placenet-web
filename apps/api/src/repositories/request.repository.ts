import { db, withTransaction } from '../db/pool';
import { iso } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import { emptyCriteria } from '@placenet/shared';
import type { HiringRequest, JobCriteria, JobRole, RequestStatus, ReviewEvent } from '@placenet/shared';
import type { Db } from '../db/pool';

export interface RoleInput {
  title: string;
  description: string;
  location: string | null;
  employmentType: string | null;
  registrationUrl: string;
  criteria: JobCriteria;
}

interface RoleQueryRow {
  id: string;
  title: string;
  description: string;
  location: string | null;
  employment_type: string | null;
  registration_url: string;
  criteria: unknown;
  status: RequestStatus;
  shortlist_status: JobRole['shortlistStatus'];
  dispatched_at: Date | null;
  created_at: Date;
  updated_at: Date;
  shortlisted_count: number;
}

interface RequestQueryRow {
  id: string;
  title: string;
  assessment_instructions: string | null;
  status: RequestStatus;
  recruiter_id: string;
  institute_id: string;
  submitted_at: Date | null;
  reviewed_at: Date | null;
  review_note: string | null;
  created_at: Date;
  updated_at: Date;
  recruiter_name: string | null;
  institute_name: string | null;
  recruiter_deleted: boolean;
  institute_deleted: boolean;
  events: ReviewEvent[] | null;
}

export interface RequestWithRoles extends HiringRequest {
  reviewEvents: ReviewEvent[];
}

export interface RoleContext {
  role: JobRole;
  request: {
    id: string;
    title: string;
    assessmentInstructions: string | null;
    status: RequestStatus;
    recruiterId: string;
    instituteId: string;
    submittedAt: string | null;
    reviewedAt: string | null;
    reviewNote: string | null;
    createdAt: string;
    updatedAt: string;
  };
  recruiter: { id: string; name: string | null };
  institute: { id: string; name: string | null };
  /** True when the recruiter deleted their account; the role is then read-only. */
  recruiterDeleted: boolean;
  /** True when the institute was deleted; the role is then read-only. */
  instituteDeleted: boolean;
}

const parseCriteria = (value: unknown): JobCriteria => {
  if (!value || typeof value !== 'object') return emptyCriteria();
  return { ...emptyCriteria(), ...(value as Partial<JobCriteria>) };
};

const mapRole = (row: RoleQueryRow): JobRole => ({
  id: row.id,
  title: row.title,
  description: row.description,
  location: row.location ?? null,
  employmentType: (row.employment_type ?? null) as JobRole['employmentType'],
  registrationUrl: row.registration_url,
  criteria: parseCriteria(row.criteria),
  status: row.status,
  shortlistStatus: row.shortlist_status ?? 'NONE',
  shortlistedCount: row.shortlisted_count ?? 0,
  dispatchedAt: iso(row.dispatched_at),
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
});

const ROLE_QUERY = `
  SELECT j.request_id, j.id, j.title, j.description, j.location, j.employment_type, j.registration_url, j.criteria,
         j.status, j.shortlist_status, j.dispatched_at, j.created_at, j.updated_at,
         (SELECT count(*)::int FROM shortlists sl WHERE sl.role_id = j.id) AS shortlisted_count
    FROM job_roles j
   WHERE j.request_id = ANY($1::text[]) AND j.institute_id = $2
   ORDER BY j.created_at ASC
`;

/**
 * A deleted recruiter or institute still appears in historical lists; the names
 * come back as null and the `*Deleted` flags tell the UI to show the "no longer
 * exists" notice.
 */
const REQUEST_SELECT = `
  SELECT h.id, h.title, h.assessment_instructions, h.status, h.recruiter_id, h.institute_id,
         h.submitted_at, h.reviewed_at, h.review_note, h.created_at, h.updated_at,
         CASE WHEN rec.deleted_at IS NOT NULL OR ra.deletion_scheduled_at IS NOT NULL
              THEN NULL ELSE rec.company_name END AS recruiter_name,
         CASE WHEN i.deleted_at IS NOT NULL OR i.deletion_scheduled_at IS NOT NULL
              THEN NULL ELSE i.name END AS institute_name,
         (rec.deleted_at IS NOT NULL OR ra.deletion_scheduled_at IS NOT NULL) AS recruiter_deleted,
         (i.deleted_at IS NOT NULL OR i.deletion_scheduled_at IS NOT NULL) AS institute_deleted,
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

const toRequest = (row: RequestQueryRow, roles: JobRole[]): RequestWithRoles => ({
  id: row.id,
  title: row.title,
  assessmentInstructions: row.assessment_instructions ?? null,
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
  createdAt: iso(row.created_at) as string,
  updatedAt: iso(row.updated_at ?? row.created_at) as string,
  roles,
  reviewEvents: (row.events ?? []).map((event) => ({
    ...event,
    at: iso(event.at as unknown as Date) as string,
  })),
});

async function writeRoles(
  tx: Db,
  requestId: string,
  instituteId: string,
  roles: RoleInput[],
  status: RequestStatus,
  now: string,
): Promise<void> {
  for (const role of roles) {
    await tx.execute(
      `INSERT INTO job_roles (id, request_id, institute_id, title, description, location, employment_type,
                              registration_url, criteria, status, shortlist_status, dispatched_at,
                              created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, 'NONE', NULL, $11, $11)`,
      [
        newId('rol'),
        requestId,
        instituteId,
        role.title,
        role.description,
        role.location,
        role.employmentType,
        role.registrationUrl,
        JSON.stringify(role.criteria),
        status,
        now,
      ],
    );
  }
}

async function rolesFor(requestIds: string[], instituteId: string): Promise<Map<string, JobRole[]>> {
  if (requestIds.length === 0) return new Map();
  const rows = await db.query<RoleQueryRow & { request_id: string }>(ROLE_QUERY, [requestIds, instituteId]);
  const map = new Map<string, JobRole[]>();
  for (const row of rows) {
    const list = map.get(row.request_id) ?? [];
    list.push(mapRole(row));
    map.set(row.request_id, list);
  }
  return map;
}

export const requestRepository = {
  /** A recruiter addresses a new request to one institute of their choosing. */
  async create(input: {
    recruiterId: string;
    instituteId: string;
    title: string;
    assessmentInstructions: string | null;
    roles: RoleInput[];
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
        `INSERT INTO hiring_requests (id, recruiter_id, institute_id, title, assessment_instructions, status,
                                      submitted_at, reviewed_at, review_note, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NULL, NULL, $8, $8)`,
        [
          requestId,
          input.recruiterId,
          input.instituteId,
          input.title,
          input.assessmentInstructions,
          input.status,
          submittedAt,
          now,
        ],
      );
      await writeRoles(tx, requestId, input.instituteId, input.roles, input.status, now);
    });

    return requestId;
  },

  async update(input: {
    requestId: string;
    recruiterId: string;
    title: string;
    assessmentInstructions: string | null;
    roles: RoleInput[];
    status: RequestStatus;
  }): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      const owned = await tx.queryOne<{ institute_id: string }>(
        'SELECT institute_id FROM hiring_requests WHERE id = $1 AND recruiter_id = $2 FOR UPDATE',
        [input.requestId, input.recruiterId],
      );
      if (!owned) throw new Error("We couldn't find that request.");

      await tx.execute('DELETE FROM job_roles WHERE request_id = $1', [input.requestId]);
      await tx.execute(
        `UPDATE hiring_requests
            SET title = $2, assessment_instructions = $3, updated_at = $4, status = $5,
                submitted_at = CASE WHEN $5 = 'SUBMITTED' THEN $4 ELSE submitted_at END,
                review_note = CASE WHEN $5 = 'SUBMITTED' THEN NULL ELSE review_note END,
                reviewed_at = CASE WHEN $5 = 'SUBMITTED' THEN NULL ELSE reviewed_at END
          WHERE id = $1`,
        [input.requestId, input.title, input.assessmentInstructions, now, input.status],
      );
      await writeRoles(tx, input.requestId, owned.institute_id, input.roles, input.status, now);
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
            SET status = $3, review_note = $4, reviewed_at = $5, reviewed_by_admin_id = $6, updated_at = $5
          WHERE id = $1 AND institute_id = $2`,
        [input.requestId, input.instituteId, input.status, input.note, now, input.adminId],
      );
      await tx.execute(
        `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
         VALUES ($1, $2, $3, $4, $5, $6, 'INSTITUTE_ADMIN', $7, $8)`,
        [newId('rev'), input.requestId, input.action, input.previousStatus, input.status, input.note, input.adminId, now],
      );
      await tx.execute('UPDATE job_roles SET status = $2, updated_at = $3 WHERE request_id = $1', [
        input.requestId,
        input.status,
        now,
      ]);
    });
  },

  async submit(input: { requestId: string; recruiterId: string; previousStatus: RequestStatus }): Promise<void> {
    const now = nowIso();
    await withTransaction(async (tx) => {
      const changed = await tx.execute(
        `UPDATE hiring_requests
            SET status = 'SUBMITTED', submitted_at = $3, updated_at = $3, review_note = NULL, reviewed_at = NULL
          WHERE id = $1 AND recruiter_id = $2`,
        [input.requestId, input.recruiterId, now],
      );
      if (changed === 0) return;

      await tx.execute(
        `INSERT INTO review_events (id, request_id, action, from_status, to_status, note, actor_role, actor_id, at)
         VALUES ($1, $2, 'REQUEST_SUBMITTED', $3, 'SUBMITTED', NULL, 'RECRUITER', $4, $5)`,
        [newId('rev'), input.requestId, input.previousStatus, input.recruiterId, now],
      );
      await tx.execute("UPDATE job_roles SET status = 'SUBMITTED', updated_at = $2 WHERE request_id = $1", [
        input.requestId,
        now,
      ]);
    });
  },

  async getForInstitute(requestId: string, instituteId: string): Promise<RequestWithRoles | null> {
    const row = await db.queryOne<RequestQueryRow>(
      `${REQUEST_SELECT} WHERE h.id = $1 AND h.institute_id = $2`,
      [requestId, instituteId],
    );
    if (!row) return null;
    const roles = await db.query<RoleQueryRow>(ROLE_QUERY, [[requestId], instituteId]);
    return toRequest(row, roles.map(mapRole));
  },

  async getForRecruiter(requestId: string, recruiterId: string): Promise<RequestWithRoles | null> {
    const row = await db.queryOne<RequestQueryRow>(
      `${REQUEST_SELECT} WHERE h.id = $1 AND h.recruiter_id = $2`,
      [requestId, recruiterId],
    );
    if (!row) return null;
    const roles = await db.query<RoleQueryRow>(ROLE_QUERY, [[requestId], row.institute_id]);
    return toRequest(row, roles.map(mapRole));
  },

  async listForInstitute(
    instituteId: string,
    filters: { status: RequestStatus | null; q: string },
  ): Promise<RequestWithRoles[]> {
    const rows = await db.query<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.institute_id = $1
          AND ($2::text IS NULL OR h.status = $2)
          AND ($3 = '' OR lower(h.title) LIKE '%' || lower($3) || '%'
               OR lower(rec.company_name) LIKE '%' || lower($3) || '%')
        ORDER BY h.created_at DESC`,
      [instituteId, filters.status, filters.q],
    );
    const byRequest = await rolesFor(rows.map((row) => row.id), instituteId);
    return rows.map((row) => toRequest(row, byRequest.get(row.id) ?? []));
  },

  async listForRecruiter(
    recruiterId: string,
    filters: { status: RequestStatus | null },
  ): Promise<RequestWithRoles[]> {
    const rows = await db.query<RequestQueryRow>(
      `${REQUEST_SELECT}
        WHERE h.recruiter_id = $1
          AND ($2::text IS NULL OR h.status = $2)
        ORDER BY h.created_at DESC`,
      [recruiterId, filters.status],
    );

    const instituteIds = [...new Set(rows.map((row) => row.institute_id))];
    const byRequest = new Map<string, JobRole[]>();
    for (const instituteId of instituteIds) {
      const ids = rows.filter((row) => row.institute_id === instituteId).map((row) => row.id);
      const roles = await rolesFor(ids, instituteId);
      for (const [requestId, list] of roles) byRequest.set(requestId, list);
    }
    return rows.map((row) => toRequest(row, byRequest.get(row.id) ?? []));
  },

  async getRoleContext(roleId: string, instituteId: string): Promise<RoleContext | null> {
    const row = await db.queryOne<{
      role_id: string;
      role_title: string;
      role_description: string;
      role_location: string | null;
      role_employment_type: string | null;
      role_registration_url: string;
      role_criteria: unknown;
      role_status: RequestStatus;
      role_shortlist_status: JobRole['shortlistStatus'];
      role_dispatched_at: Date | null;
      role_created_at: Date;
      role_updated_at: Date;
      shortlisted_count: number;
      request_id: string;
      request_title: string;
      request_instructions: string | null;
      request_status: RequestStatus;
      request_recruiter_id: string;
      request_institute_id: string;
      request_submitted_at: Date | null;
      request_reviewed_at: Date | null;
      request_review_note: string | null;
      request_created_at: Date;
      request_updated_at: Date;
      recruiter_id: string;
      recruiter_name: string | null;
      institute_name: string | null;
      recruiter_deleted: boolean;
      institute_deleted: boolean;
    }>(
      `SELECT j.id AS role_id, j.title AS role_title, j.description AS role_description,
              j.location AS role_location, j.employment_type AS role_employment_type,
              j.registration_url AS role_registration_url, j.criteria AS role_criteria,
              j.status AS role_status, j.shortlist_status AS role_shortlist_status,
              j.dispatched_at AS role_dispatched_at, j.created_at AS role_created_at,
              j.updated_at AS role_updated_at,
              (SELECT count(*)::int FROM shortlists sl WHERE sl.role_id = j.id) AS shortlisted_count,
              h.id AS request_id, h.title AS request_title, h.assessment_instructions AS request_instructions,
              h.status AS request_status, h.recruiter_id AS request_recruiter_id,
              h.institute_id AS request_institute_id, h.submitted_at AS request_submitted_at,
              h.reviewed_at AS request_reviewed_at, h.review_note AS request_review_note,
              h.created_at AS request_created_at, h.updated_at AS request_updated_at,
              rec.id AS recruiter_id, rec.company_name AS recruiter_name, i.name AS institute_name,
              (rec.deleted_at IS NOT NULL OR ra.deletion_scheduled_at IS NOT NULL) AS recruiter_deleted,
              (i.deleted_at IS NOT NULL OR i.deletion_scheduled_at IS NOT NULL) AS institute_deleted
         FROM job_roles j
         JOIN hiring_requests h ON h.id = j.request_id
         JOIN recruiters rec ON rec.id = h.recruiter_id
         LEFT JOIN accounts ra ON ra.id = rec.account_id
         JOIN institutes i ON i.id = h.institute_id
        WHERE j.id = $1 AND j.institute_id = $2`,
      [roleId, instituteId],
    );
    if (!row) return null;

    return {
      role: mapRole({
        id: row.role_id,
        title: row.role_title,
        description: row.role_description,
        location: row.role_location,
        employment_type: row.role_employment_type,
        registration_url: row.role_registration_url,
        criteria: row.role_criteria,
        status: row.role_status,
        shortlist_status: row.role_shortlist_status,
        dispatched_at: row.role_dispatched_at,
        created_at: row.role_created_at,
        updated_at: row.role_updated_at,
        shortlisted_count: row.shortlisted_count ?? 0,
      }),
      request: {
        id: row.request_id,
        title: row.request_title,
        assessmentInstructions: row.request_instructions ?? null,
        status: row.request_status,
        recruiterId: row.request_recruiter_id,
        instituteId: row.request_institute_id,
        submittedAt: iso(row.request_submitted_at),
        reviewedAt: iso(row.request_reviewed_at),
        reviewNote: row.request_review_note ?? null,
        createdAt: iso(row.request_created_at) as string,
        updatedAt: iso(row.request_updated_at ?? row.request_created_at) as string,
      },
      recruiter: { id: row.recruiter_id, name: row.recruiter_name ?? null },
      institute: { id: row.request_institute_id, name: row.institute_name ?? null },
      recruiterDeleted: Boolean(row.recruiter_deleted),
      instituteDeleted: Boolean(row.institute_deleted),
    };
  },

  async countForInstitute(instituteId: string, status: RequestStatus): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM hiring_requests WHERE institute_id = $1 AND status = $2',
      [instituteId, status],
    );
    return row?.total ?? 0;
  },

  async deleteDraft(requestId: string, recruiterId: string): Promise<boolean> {
    const changed = await db.execute('DELETE FROM hiring_requests WHERE id = $1 AND recruiter_id = $2', [
      requestId,
      recruiterId,
    ]);
    return changed > 0;
  },

  async countRolesForRequest(requestId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      'SELECT count(*)::int AS total FROM job_roles WHERE request_id = $1',
      [requestId],
    );
    return row?.total ?? 0;
  },
};
