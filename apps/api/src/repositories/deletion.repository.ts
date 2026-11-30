import type { ManagedTransaction } from 'neo4j-driver';
import type { DeletionSource } from '@placenet/shared';
import { readQuery, withTransaction, writeQuery } from '../db/neo4j';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { newId, nowIso } from '../lib/ids';

/**
 * Deletion in two stages.
 *
 * 1. **Scheduled** — the account loses its role label and gains
 *    `:PendingDeletion`, so every query in the product stops seeing it at once
 *    while the data stays intact for a possible restore. Sessions are dropped.
 * 2. **Finalised** — after the grace period the personal properties are removed
 *    and the node becomes a tombstone (`:DeletedStudent` and friends), which
 *    keeps historical relationships valid without keeping anyone's data.
 *
 * A scheduled account is invisible everywhere except two places: sign-in (so it
 * can reach the cancellation screen) and the institute's own student list (so
 * the institute can restore it).
 */

export type DeletionKind = 'STUDENT' | 'RECRUITER' | 'INSTITUTE' | 'INSTITUTE_ADMIN';
export type { DeletionSource };

const STUDENT_PERSONAL_PROPERTIES = [
  'fullName',
  'rollNumber',
  'rollNumberKey',
  'email',
  'passwordHash',
  'dateOfBirth',
  'gender',
  'phone',
  'city',
  'state',
  'linkedin',
  'github',
  'portfolio',
  'activeBacklogs',
  'emailNotifications',
  'createdAt',
  'updatedAt',
];

const RECRUITER_PERSONAL_PROPERTIES = [
  'email',
  'username',
  'passwordHash',
  'companyName',
  'companyNameKey',
  'website',
  'contactPersonName',
  'contactPhone',
  'description',
  'emailNotifications',
  'createdAt',
  'updatedAt',
];

const INSTITUTE_CONFIG_PROPERTIES = [
  'name',
  'aisheCode',
  'state',
  'district',
  'website',
  'contactEmail',
  'contactPhone',
  'active',
  'studentCodeHash',
  'studentCodeUpdatedAt',
  'createdAt',
  'updatedAt',
];

const PENDING_PROPERTIES = [
  'deletionKind',
  'deletionSource',
  'deletionScheduledAt',
  'deletionRequestedAt',
  'deletionRequestedBy',
];

/** Statuses that still expect a decision. An APPROVED request is already settled. */
const OPEN_REQUEST_STATUSES = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED'];

/**
 * Closes requests that can never be decided once the other party is gone, so
 * they stop occupying the "awaiting review" queue. Recorded as a normal
 * rejection with a SYSTEM actor, which keeps the history honest.
 */
async function closeOpenRequests(
  tx: ManagedTransaction,
  owner: { key: 'recruiterId' | 'instituteId'; value: string },
  note: string,
): Promise<void> {
  const now = nowIso();
  const found = await tx.run(
    `MATCH (h:HiringRequest {${owner.key}: $value})
     WHERE h.status IN $statuses
     RETURN h.id AS id, h.status AS status`,
    { value: owner.value, statuses: OPEN_REQUEST_STATUSES },
  );

  for (const record of found.records) {
    await tx.run(
      `MATCH (h:HiringRequest {id: $id})
       SET h.status = 'REJECTED', h.reviewNote = $note, h.reviewedAt = $now, h.updatedAt = $now
       CREATE (h)-[:HAS_REVIEW_EVENT]->(ev:ReviewEvent {
         id: $eventId, action: 'REQUEST_REJECTED', fromStatus: $from, toStatus: 'REJECTED',
         note: $note, actorRole: 'SYSTEM', actorId: null, at: $now
       })
       WITH h
       MATCH (h)-[:CONTAINS_ROLE]->(j:JobRole)
       SET j.status = 'REJECTED', j.updatedAt = $now`,
      {
        id: record.get('id') as string,
        from: record.get('status') as string,
        note,
        now,
        eventId: newId('rev'),
      },
    );
  }
}

const removeList = (alias: string, properties: string[]): string =>
  properties.map((property) => `REMOVE ${alias}.${property}`).join('\n');

const restoreList = (alias: string): string => removeList(alias, PENDING_PROPERTIES);

/** Removes the sessions, reset tokens and pending registrations of accounts that no longer exist. */
async function purgeCredentials(tx: ManagedTransaction, accountIds: string[], emails: (string | null)[]): Promise<void> {
  if (accountIds.length > 0) {
    await tx.run('MATCH (s:Session) WHERE s.userId IN $ids DELETE s', { ids: accountIds });
    await tx.run('MATCH (r:PasswordReset) WHERE r.accountId IN $ids DELETE r', { ids: accountIds });
  }
  const addresses = emails.filter((email): email is string => Boolean(email));
  if (addresses.length > 0) {
    await tx.run('MATCH (p:PendingRegistration) WHERE p.email IN $emails DELETE p', { emails: addresses });
  }
}

export interface DueDeletionRow {
  id: string;
  kind: DeletionKind;
  source: DeletionSource | null;
  instituteId: string | null;
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  name: string | null;
  deletionScheduledAt: string | null;
}

async function readDue(now: string): Promise<DueDeletionRow[]> {
  return withTransaction(async (tx) => {
    const result = await tx.run(
      `MATCH (n:PendingDeletion)
       WHERE n.deletionScheduledAt IS NOT NULL AND n.deletionScheduledAt <= $now
       RETURN n.id AS id, n.deletionKind AS kind, n.deletionSource AS source, n.instituteId AS instituteId,
              n.email AS email, n.fullName AS fullName, n.companyName AS companyName, n.name AS name,
              n.deletionScheduledAt AS deletionScheduledAt
       ORDER BY n.deletionScheduledAt ASC
       LIMIT 100`,
      { now },
    );
    return result.records.map((record) => ({
      id: record.get('id') as string,
      kind: record.get('kind') as DeletionKind,
      source: (record.get('source') as DeletionSource | null) ?? null,
      instituteId: (record.get('instituteId') as string | null) ?? null,
      email: (record.get('email') as string | null) ?? null,
      fullName: (record.get('fullName') as string | null) ?? null,
      companyName: (record.get('companyName') as string | null) ?? null,
      name: (record.get('name') as string | null) ?? null,
      deletionScheduledAt: (record.get('deletionScheduledAt') as string | null) ?? null,
    }));
  });
}

export const deletionRepository = {
  // ---------------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------------

  async scheduleStudent(input: {
    studentId: string;
    instituteId: string;
    scheduledAt: string;
    source: DeletionSource;
    requestedBy: string | null;
  }): Promise<boolean> {
    invalidateEvaluation(input.instituteId);
    const now = nowIso();
    const rows = await writeQuery<{ id: string }>(
      `MATCH (s:Student {id: $studentId, instituteId: $instituteId})
       SET s:PendingDeletion, s.deletionKind = 'STUDENT', s.deletionSource = $source,
           s.deletionScheduledAt = $scheduledAt, s.deletionRequestedAt = $now, s.deletionRequestedBy = $requestedBy
       REMOVE s:Student
       RETURN s.id AS id`,
      {
        studentId: input.studentId,
        instituteId: input.instituteId,
        scheduledAt: input.scheduledAt,
        source: input.source,
        requestedBy: input.requestedBy,
        now,
      },
    );
    return rows.length > 0;
  },

  async scheduleRecruiter(recruiterId: string, scheduledAt: string): Promise<boolean> {
    const now = nowIso();
    const rows = await writeQuery<{ id: string }>(
      `MATCH (r:Recruiter {id: $recruiterId})
       SET r:PendingDeletion, r.deletionKind = 'RECRUITER', r.deletionSource = 'SELF',
           r.deletionScheduledAt = $scheduledAt, r.deletionRequestedAt = $now
       REMOVE r:Recruiter
       RETURN r.id AS id`,
      { recruiterId, scheduledAt, now },
    );
    return rows.length > 0;
  },

  /**
   * Closing an institute freezes everything inside it: the institute, its
   * administrators and every student. Requests addressed to it become read-only
   * automatically, because the institute label is gone.
   */
  async scheduleInstitute(instituteId: string, scheduledAt: string, requestedBy: string | null): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const found = await tx.run('MATCH (i:Institute {id: $instituteId}) RETURN i.id AS id', { instituteId });
      if (found.records.length === 0) return false;

      await tx.run(
        `MATCH (i:Institute {id: $instituteId})
         SET i:PendingDeletion, i.deletionKind = 'INSTITUTE', i.deletionSource = 'SELF',
             i.deletionScheduledAt = $scheduledAt, i.deletionRequestedAt = $now, i.deletionRequestedBy = $requestedBy
         REMOVE i:Institute`,
        { instituteId, scheduledAt, now, requestedBy },
      );
      await tx.run(
        `MATCH (a:InstituteAdmin {instituteId: $instituteId})
         SET a:PendingDeletion, a.deletionKind = 'INSTITUTE_ADMIN', a.deletionSource = 'SELF',
             a.deletionScheduledAt = $scheduledAt, a.deletionRequestedAt = $now
         REMOVE a:InstituteAdmin`,
        { instituteId, scheduledAt, now },
      );
      // Every administrator is signed out, not just the one who asked.
      await tx.run(
        `MATCH (a:PendingDeletion {instituteId: $instituteId, deletionKind: 'INSTITUTE_ADMIN'})
         WITH collect(a.id) AS ids
         MATCH (sess:Session) WHERE sess.userId IN ids
         DELETE sess`,
        { instituteId },
      );
      await tx.run(
        `MATCH (s:Student {instituteId: $instituteId})
         SET s:PendingDeletion, s.deletionKind = 'STUDENT', s.deletionSource = 'INSTITUTE_CLOSED',
             s.deletionScheduledAt = $scheduledAt, s.deletionRequestedAt = $now
         REMOVE s:Student`,
        { instituteId, scheduledAt, now },
      );
      // Signed out everywhere, students included.
      await tx.run(
        `MATCH (s:PendingDeletion {instituteId: $instituteId, deletionKind: 'STUDENT'})
         WITH collect(s.id) AS ids
         MATCH (sess:Session) WHERE sess.userId IN ids
         DELETE sess`,
        { instituteId },
      );
      return true;
    });
  },

  // ---------------------------------------------------------------------------
  // Restoring
  // ---------------------------------------------------------------------------

  async restoreStudent(studentId: string, instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const rows = await writeQuery<{ id: string }>(
      `MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId, deletionKind: 'STUDENT'})
       SET s:Student
       REMOVE s:PendingDeletion
       ${restoreList('s')}
       RETURN s.id AS id`,
      { studentId, instituteId },
    );
    return rows.length > 0;
  },

  async restoreRecruiter(recruiterId: string): Promise<boolean> {
    const rows = await writeQuery<{ id: string }>(
      `MATCH (r:PendingDeletion {id: $recruiterId, deletionKind: 'RECRUITER'})
       SET r:Recruiter
       REMOVE r:PendingDeletion
       ${restoreList('r')}
       RETURN r.id AS id`,
      { recruiterId },
    );
    return rows.length > 0;
  },

  /** Restores the institute, its administrators, and the students it took with it. */
  async restoreInstitute(instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    return withTransaction(async (tx) => {
      const found = await tx.run(
        "MATCH (i:PendingDeletion {id: $instituteId, deletionKind: 'INSTITUTE'}) RETURN i.id AS id",
        { instituteId },
      );
      if (found.records.length === 0) return false;

      await tx.run(
        `MATCH (i:PendingDeletion {id: $instituteId, deletionKind: 'INSTITUTE'})
         SET i:Institute
         REMOVE i:PendingDeletion
         ${restoreList('i')}`,
        { instituteId },
      );
      await tx.run(
        `MATCH (a:PendingDeletion {instituteId: $instituteId, deletionKind: 'INSTITUTE_ADMIN'})
         SET a:InstituteAdmin
         REMOVE a:PendingDeletion
         ${restoreList('a')}`,
        { instituteId },
      );
      // Only the students suspended *because the institute closed*. A student
      // the institute removed individually stays scheduled.
      await tx.run(
        `MATCH (s:PendingDeletion {instituteId: $instituteId, deletionKind: 'STUDENT', deletionSource: 'INSTITUTE_CLOSED'})
         SET s:Student
         REMOVE s:PendingDeletion
         ${restoreList('s')}`,
        { instituteId },
      );
      return true;
    });
  },

  // ---------------------------------------------------------------------------
  // Finalisation
  // ---------------------------------------------------------------------------

  async findDue(now: string): Promise<DueDeletionRow[]> {
    return readDue(now);
  },

  async listPendingAdmins(instituteId: string): Promise<{ id: string; email: string }[]> {
    const rows = await readQuery<{ id: string; email: string }>(
      `MATCH (a:PendingDeletion {instituteId: $instituteId, deletionKind: 'INSTITUTE_ADMIN'})
       RETURN a.id AS id, a.email AS email`,
      { instituteId },
    );
    return rows;
  },

  async finaliseStudent(studentId: string, instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const found = await tx.run(
        "MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId, deletionKind: 'STUDENT'}) RETURN s.email AS email",
        { studentId, instituteId },
      );
      if (found.records.length === 0) return false;
      const email = (found.records[0]?.get('email') as string | null) ?? null;

      await tx.run(
        `MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId, deletionKind: 'STUDENT'})
         OPTIONAL MATCH (s)-[:HAS_EDUCATION|HAS_EXPERIENCE]->(child)
         WITH child WHERE child IS NOT NULL
         DETACH DELETE child`,
        { studentId, instituteId },
      );
      await tx.run(
        `MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId})-[:RECEIVED]->(n:Notification)
         DETACH DELETE n`,
        { studentId, instituteId },
      );
      await tx.run(
        `MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId})-[link:HAS_SKILL]->(:Skill)
         DELETE link`,
        { studentId, instituteId },
      );
      await tx.run(
        `MATCH (s:PendingDeletion {id: $studentId, instituteId: $instituteId, deletionKind: 'STUDENT'})
         SET s:DeletedStudent
         REMOVE s:PendingDeletion
         ${removeList('s', STUDENT_PERSONAL_PROPERTIES)}
         ${removeList('s', PENDING_PROPERTIES)}
         SET s.deletedAt = $now`,
        { studentId, instituteId, now },
      );

      await purgeCredentials(tx, [studentId], email ? [email] : []);
      return true;
    });
  },

  async finaliseRecruiter(recruiterId: string): Promise<boolean> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const found = await tx.run(
        "MATCH (r:PendingDeletion {id: $recruiterId, deletionKind: 'RECRUITER'}) RETURN r.email AS email",
        { recruiterId },
      );
      if (found.records.length === 0) return false;
      const email = (found.records[0]?.get('email') as string | null) ?? null;

      await closeOpenRequests(
        tx,
        { key: 'recruiterId', value: recruiterId },
        "Closed automatically because the recruiter's account was deleted.",
      );

      await tx.run(
        `MATCH (r:PendingDeletion {id: $recruiterId, deletionKind: 'RECRUITER'})
         SET r:DeletedRecruiter
         REMOVE r:PendingDeletion
         ${removeList('r', RECRUITER_PERSONAL_PROPERTIES)}
         ${removeList('r', PENDING_PROPERTIES)}
         SET r.deletedAt = $now`,
        { recruiterId, now },
      );

      await purgeCredentials(tx, [recruiterId], email ? [email] : []);
      return true;
    });
  },

  async finaliseInstitute(instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    return withTransaction(async (tx) => {
      const found = await tx.run(
        "MATCH (i:PendingDeletion {id: $instituteId, deletionKind: 'INSTITUTE'}) RETURN i.id AS id",
        { instituteId },
      );
      if (found.records.length === 0) return false;

      await closeOpenRequests(
        tx,
        { key: 'instituteId', value: instituteId },
        "Closed automatically because the institute's account was deleted.",
      );

      // Two label-scoped reads so the instituteId indexes are used.
      const students = await tx.run(
        `MATCH (a:PendingDeletion {instituteId: $instituteId, deletionKind: 'STUDENT'})
         RETURN a.id AS id, a.email AS email
         UNION
         MATCH (a:Student {instituteId: $instituteId}) RETURN a.id AS id, a.email AS email`,
        { instituteId },
      );
      const admins = await tx.run(
        `MATCH (a:PendingDeletion {instituteId: $instituteId, deletionKind: 'INSTITUTE_ADMIN'})
         RETURN a.id AS id, a.email AS email
         UNION
         MATCH (a:InstituteAdmin {instituteId: $instituteId}) RETURN a.id AS id, a.email AS email`,
        { instituteId },
      );
      const accountRows = [...students.records, ...admins.records];
      const accountIds = accountRows.map((record) => record.get('id') as string);
      const emails = accountRows.map((record) => record.get('email') as string | null);

      await tx.run(
        `MATCH (s {instituteId: $instituteId})
         WHERE s:Student OR (s:PendingDeletion AND s.deletionKind = 'STUDENT')
         OPTIONAL MATCH (s)-[:HAS_EDUCATION|HAS_EXPERIENCE]->(child)
         WITH child WHERE child IS NOT NULL
         DETACH DELETE child`,
        { instituteId },
      );
      await tx.run(
        `MATCH (s {instituteId: $instituteId})-[:RECEIVED]->(n:Notification)
         WHERE s:Student OR (s:PendingDeletion AND s.deletionKind = 'STUDENT')
         DETACH DELETE n`,
        { instituteId },
      );
      await tx.run(
        `MATCH (s {instituteId: $instituteId})-[link:HAS_SKILL]->(:Skill)
         WHERE s:Student OR (s:PendingDeletion AND s.deletionKind = 'STUDENT')
         DELETE link`,
        { instituteId },
      );
      await tx.run(
        `MATCH (s {instituteId: $instituteId})
         WHERE s:Student OR (s:PendingDeletion AND s.deletionKind = 'STUDENT')
         SET s:DeletedStudent
         REMOVE s:Student, s:PendingDeletion
         ${removeList('s', STUDENT_PERSONAL_PROPERTIES)}
         ${removeList('s', PENDING_PROPERTIES)}
         SET s.deletedAt = $now`,
        { instituteId, now },
      );

      // Administrator accounts have no historical value: remove them outright.
      await tx.run(
        `MATCH (a {instituteId: $instituteId})
         WHERE a:InstituteAdmin OR (a:PendingDeletion AND a.deletionKind = 'INSTITUTE_ADMIN')
         DETACH DELETE a`,
        { instituteId },
      );
      await tx.run('MATCH (n:Notification {instituteId: $instituteId}) DETACH DELETE n', { instituteId });
      // The skill catalogue is institute configuration, so it goes too. Historical
      // roles keep their criteria JSON; the skill ids simply stop resolving.
      await tx.run('MATCH (k:Skill {instituteId: $instituteId}) DETACH DELETE k', { instituteId });

      await tx.run(
        `MATCH (i:PendingDeletion {id: $instituteId, deletionKind: 'INSTITUTE'})
         SET i:DeletedInstitute
         REMOVE i:PendingDeletion
         ${removeList('i', INSTITUTE_CONFIG_PROPERTIES)}
         ${removeList('i', PENDING_PROPERTIES)}
         SET i.deletedAt = $now`,
        { instituteId, now },
      );

      await purgeCredentials(tx, accountIds, emails);
      return true;
    });
  },
};
