import { readOne, readQuery, withTransaction, writeQuery } from '../db/neo4j';
import { isConstraintError } from '../db/neo4j';
import { newId, nowIso } from '../lib/ids';
import type { OnboardingRequestSummary, OnboardingStatus } from '@placenet/shared';

/**
 * A student does not get an account on sign-up. They file one request per
 * institute, and an administrator approves or rejects it. Until then nothing
 * exists except this node — no Student, no session, no email uniqueness.
 */
export interface OnboardingRequestRow {
  id: string;
  instituteId: string;
  fullName: string;
  email: string;
  emailKey: string;
  rollNumber: string;
  rollNumberKey: string;
  passwordHash: string;
  gender: string | null;
  resumeUrl: string | null;
  status: OnboardingStatus;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
}

const PROJECTION = `r { .id, .instituteId, .fullName, .email, .emailKey, .rollNumber, .rollNumberKey,
  .passwordHash, .gender, .resumeUrl, .status, .createdAt, .expiresAt, .decidedAt } AS request`;

const SUMMARY = `r { .id, .fullName, .email, .rollNumber, .gender, .resumeUrl, .status, .createdAt, .expiresAt, .decidedAt } AS request`;
export const onboardingRepository = {
  /**
   * Creates one open request. `pendingKey` is unique, so two simultaneous
   * submissions from the same address cannot both succeed.
   */
  async createPending(input: {
    instituteId: string;
    fullName: string;
    email: string;
    emailKey: string;
    rollNumber: string;
    rollNumberKey: string;
    passwordHash: string;
    gender: string;
    resumeUrl: string;
    expiresAt: string;
  }): Promise<{ id: string; expiresAt: string } | null> {
    const id = newId('onb');
    const now = nowIso();
    try {
      const rows = await writeQuery<{ id: string; expiresAt: string }>(
        `MATCH (i:Institute {id: $instituteId, active: true})
         CREATE (r:OnboardingRequest {
           id: $id, instituteId: $instituteId, fullName: $fullName, email: $email, emailKey: $emailKey,
           rollNumber: $rollNumber, rollNumberKey: $rollNumberKey, passwordHash: $passwordHash,
           gender: $gender, resumeUrl: $resumeUrl,
           status: 'PENDING', pendingKey: $pendingKey, createdAt: $now, updatedAt: $now, expiresAt: $expiresAt
         })
         CREATE (r)-[:ADDRESSED_TO]->(i)
         RETURN r.id AS id, r.expiresAt AS expiresAt`,
        {
          id,
          instituteId: input.instituteId,
          fullName: input.fullName,
          email: input.email,
          emailKey: input.emailKey,
          rollNumber: input.rollNumber,
          rollNumberKey: input.rollNumberKey,
          passwordHash: input.passwordHash,
          gender: input.gender,
          resumeUrl: input.resumeUrl,
          pendingKey: `${input.instituteId}:${input.emailKey}`,
          now,
          expiresAt: input.expiresAt,
        },
      );
      return rows[0] ?? null;
    } catch (error) {
      // A second open request for the same address hit the unique key.
      if (isConstraintError(error)) return null;
      throw error;
    }
  },

  async listForInstitute(instituteId: string, q = ''): Promise<OnboardingRequestSummary[]> {
    return readQuery<{ request: Omit<OnboardingRequestSummary, 'decidedByName'>; decidedByName: string | null }>(
      `MATCH (r:OnboardingRequest {instituteId: $instituteId})
       WHERE r.status IN ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED']
         AND ($q = '' OR toLower(r.fullName) CONTAINS $q OR toLower(r.email) CONTAINS $q
              OR toLower(r.rollNumber) CONTAINS $q)
       OPTIONAL MATCH (admin:InstituteAdmin {id: r.decidedBy})
       RETURN ${SUMMARY}, admin.fullName AS decidedByName
       ORDER BY CASE r.status WHEN 'PENDING' THEN 0 ELSE 1 END, r.createdAt DESC
       LIMIT 200`,
      { instituteId, q },
    ).then((rows) =>
      rows.map((row) => ({ ...row.request, decidedByName: row.decidedByName ?? null }) as OnboardingRequestSummary),
    );
  },

  /**
   * Approves a request and creates the account in the same transaction, so a
   * duplicate email or roll number cannot leave a half-approved request behind.
   */
  async approve(input: {
    instituteId: string;
    requestId: string;
    adminId: string;
  }): Promise<{ request: OnboardingRequestRow; studentId: string } | null> {
    const now = nowIso();
    const studentId = newId('stu');
    return withTransaction(async (tx) => {
      const result = await tx.run(
        `MATCH (r:OnboardingRequest {id: $requestId, instituteId: $instituteId, status: 'PENDING'})
         MATCH (i:Institute {id: $instituteId, active: true})
         CREATE (s:Student {
           id: $studentId, fullName: r.fullName, rollNumber: r.rollNumber, rollNumberKey: r.rollNumberKey,
           email: r.email, passwordHash: r.passwordHash, gender: r.gender, resumeUrl: r.resumeUrl,
           instituteId: $instituteId, emailNotifications: true, createdAt: $now, updatedAt: $now
         })
         CREATE (s)-[:BELONGS_TO]->(i)
         SET r.status = 'APPROVED', r.decidedAt = $now, r.decidedBy = $adminId, r.updatedAt = $now
         REMOVE r.pendingKey, r.passwordHash
         RETURN ${PROJECTION}, s.id AS studentId`,
        { requestId: input.requestId, instituteId: input.instituteId, adminId: input.adminId, studentId, now },
      );
      const record = result.records[0];
      if (!record) return null;
      return {
        request: record.get('request') as OnboardingRequestRow,
        studentId: record.get('studentId') as string,
      };
    });
  },

  /** Rejects a request, optionally blocking the address in the same transaction. */
  async reject(input: {
    instituteId: string;
    requestId: string;
    adminId: string;
    note: string | null;
    block: boolean;
  }): Promise<OnboardingRequestRow | null> {
    const now = nowIso();
    return withTransaction(async (tx) => {
      const result = await tx.run(
        `MATCH (r:OnboardingRequest {id: $requestId, instituteId: $instituteId, status: 'PENDING'})
         SET r.status = 'REJECTED', r.decidedAt = $now, r.decidedBy = $adminId,
             r.decisionNote = $note, r.updatedAt = $now
         REMOVE r.pendingKey, r.passwordHash
         RETURN ${PROJECTION}`,
        {
          requestId: input.requestId,
          instituteId: input.instituteId,
          adminId: input.adminId,
          note: input.note,
          now,
        },
      );
      const request = (result.records[0]?.get('request') as OnboardingRequestRow | undefined) ?? null;

      if (request && input.block) {
        await tx.run(
          `MERGE (b:EmailBan {instituteId: $instituteId, emailKey: $emailKey})
             ON CREATE SET b.id = $banId, b.email = $email, b.createdAt = $now
             SET b.reason = $reason, b.updatedAt = $now`,
          {
            instituteId: input.instituteId,
            emailKey: request.emailKey,
            email: request.email,
            reason: input.note,
            banId: newId('ban'),
            now,
          },
        );
      }

      return request;
    });
  },

  async countPending(instituteId: string): Promise<number> {
    const row = await readOne<{ total: number }>(
      "MATCH (r:OnboardingRequest {instituteId: $instituteId, status: 'PENDING'}) RETURN count(r) AS total",
      { instituteId },
    );
    return row?.total ?? 0;
  },

  async findPending(instituteId: string, id: string): Promise<OnboardingRequestRow | null> {
    const row = await readOne<{ request: OnboardingRequestRow }>(
      `MATCH (r:OnboardingRequest {id: $id, instituteId: $instituteId, status: 'PENDING'}) RETURN ${PROJECTION}`,
      { id, instituteId },
    );
    return row?.request ?? null;
  },

  /** Corrects the number on a request that has not been decided yet. */
  async updateRollNumber(
    instituteId: string,
    id: string,
    rollNumber: string,
    rollNumberKey: string,
  ): Promise<boolean> {
    const rows = await writeQuery<{ id: string }>(
      `MATCH (r:OnboardingRequest {id: $id, instituteId: $instituteId, status: 'PENDING'})
       SET r.rollNumber = $rollNumber, r.rollNumberKey = $rollNumberKey, r.updatedAt = $now
       RETURN r.id AS id`,
      { id, instituteId, rollNumber, rollNumberKey, now: nowIso() },
    );
    return rows.length > 0;
  },

  /** Removes decided requests once their retention window has passed. */
  async deleteDecidedBefore(cutoff: string): Promise<number> {
    const rows = await writeQuery<{ removed: number }>(
      `MATCH (r:OnboardingRequest)
       WHERE r.status IN ['APPROVED', 'REJECTED', 'EXPIRED'] AND r.decidedAt <= $cutoff
       DETACH DELETE r
       RETURN count(*) AS removed`,
      { cutoff },
    );
    return Number(rows[0]?.removed ?? 0);
  },

  /** Marks every request older than its deadline as expired. Never bans. */
  async expireDue(now: string): Promise<OnboardingRequestRow[]> {
    const rows = await writeQuery<{ request: OnboardingRequestRow }>(
      `MATCH (r:OnboardingRequest {status: 'PENDING'})
       WHERE r.expiresAt <= $now
       SET r.status = 'EXPIRED', r.decidedAt = $now, r.updatedAt = $now
       REMOVE r.pendingKey
       RETURN ${PROJECTION}`,
      { now },
    );
    return rows.map((row) => row.request);
  },

  async pendingExists(instituteId: string, emailKey: string): Promise<boolean> {
    const row = await readOne<{ total: number }>(
      "MATCH (r:OnboardingRequest {instituteId: $instituteId, emailKey: $emailKey, status: 'PENDING'}) RETURN count(r) AS total",
      { instituteId, emailKey },
    );
    return (row?.total ?? 0) > 0;
  },

  /**
   * A roll number must be free among active students, students awaiting
   * deletion (they may come back) and open requests.
   */
  async rollNumberTaken(instituteId: string, rollNumberKey: string): Promise<boolean> {
    const row = await readOne<{ total: number }>(
      `RETURN COUNT { MATCH (:Student {instituteId: $instituteId, rollNumberKey: $rollNumberKey}) }
            + COUNT { MATCH (:PendingDeletion {instituteId: $instituteId, rollNumberKey: $rollNumberKey, deletionKind: 'STUDENT'}) }
            + COUNT { MATCH (:OnboardingRequest {instituteId: $instituteId, rollNumberKey: $rollNumberKey, status: 'PENDING'}) } AS total`,
      { instituteId, rollNumberKey },
    );
    return (row?.total ?? 0) > 0;
  },
};
