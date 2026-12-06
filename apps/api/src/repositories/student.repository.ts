import { db, withTransaction } from '../db/pool';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { iso, numOrNull } from '../lib/rows';
import { newId, nowIso } from '../lib/ids';
import type {
  EducationLevel,
  EducationRecord,
  ExperienceRecord,
  StudentProfile,
  StudentShortlistHistoryItem,
} from '@placenet/shared';

interface StudentQueryRow {
  id: string;
  email: string;
  email_notifications: boolean;
  full_name: string;
  roll_number: string;
  date_of_birth: string | null;
  gender: StudentProfile['gender'];
  phone: string | null;
  city: string | null;
  state: string | null;
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
  resume_url: string | null;
  created_at: Date;
  updated_at: Date;
}

interface EducationQueryRow {
  id: string;
  level: EducationLevel;
  board: string | null;
  stream: string | null;
  course_id: string | null;
  course_name: string | null;
  passing_year: number | null;
  score_type: EducationRecord['scoreType'];
  score_value: number | null;
  score_scale: number | null;
  active_backlogs: number | null;
}

interface ExperienceQueryRow {
  id: string;
  organization: string;
  job_title: string;
  start_date: string;
  end_date: string | null;
  is_current: boolean;
  description: string | null;
}

const toEducation = (row: EducationQueryRow): EducationRecord => ({
  id: row.id,
  level: row.level,
  board: row.board ?? null,
  stream: row.stream ?? null,
  courseId: row.course_id ?? null,
  courseName: row.course_name ?? null,
  passingYear: numOrNull(row.passing_year),
  scoreType: row.score_type ?? null,
  scoreValue: numOrNull(row.score_value),
  scoreScale: numOrNull(row.score_scale),
  activeBacklogs: numOrNull(row.active_backlogs),
});

const toExperience = (row: ExperienceQueryRow): ExperienceRecord => ({
  id: row.id,
  organization: row.organization,
  jobTitle: row.job_title,
  startDate: row.start_date,
  endDate: row.end_date ?? null,
  isCurrent: row.is_current === true,
  description: row.description ?? null,
});

/** Only these columns can be written through the profile form. */
const STUDENT_COLUMNS: Record<string, string> = {
  fullName: 'full_name',
  dateOfBirth: 'date_of_birth',
  gender: 'gender',
  phone: 'phone',
  city: 'city',
  state: 'state',
  linkedin: 'linkedin',
  github: 'github',
  portfolio: 'portfolio',
  resumeUrl: 'resume_url',
};

const EDUCATION_COLUMNS: Record<string, string> = {
  board: 'board',
  stream: 'stream',
  courseId: 'course_id',
  courseName: 'course_name',
  passingYear: 'passing_year',
  scoreType: 'score_type',
  scoreValue: 'score_value',
  scoreScale: 'score_scale',
  activeBacklogs: 'active_backlogs',
};

const EXPERIENCE_COLUMNS: Record<string, string> = {
  organization: 'organization',
  jobTitle: 'job_title',
  startDate: 'start_date',
  endDate: 'end_date',
  isCurrent: 'is_current',
  description: 'description',
};

export interface StudentListFilters {
  q: string;
  page: number;
  pageSize: number;
}

export interface StudentListRow {
  student: {
    id: string;
    fullName: string;
    rollNumber: string;
    email: string;
    city: string | null;
    state: string | null;
    createdAt: string;
    deletionScheduledAt: string | null;
  };
  pendingDeletion: boolean;
  ongoing: {
    courseName: string | null;
    passingYear: number | null;
    scoreType: string | null;
    scoreValue: number | null;
    scoreScale: number | null;
    activeBacklogs: number | null;
  } | null;
  skillCount: number;
}

export interface EvaluationStudentRow {
  id: string;
  fullName: string;
  rollNumber: string;
  email: string;
  gender: StudentProfile['gender'];
  emailNotifications: boolean;
  education: EducationRecord[];
  experiences: ExperienceRecord[];
  skills: { id: string; name: string }[];
}

export const studentRepository = {
  async getProfile(studentId: string, instituteId: string): Promise<StudentProfile | null> {
    const student = await db.queryOne<StudentQueryRow>(
      `SELECT s.id, a.email, a.email_notifications, s.full_name, s.roll_number, s.date_of_birth, s.gender,
              s.phone, s.city, s.state, s.linkedin, s.github, s.portfolio, s.resume_url,
              s.created_at, s.updated_at
         FROM students s
         JOIN accounts a ON a.id = s.account_id
        WHERE s.id = $1 AND s.institute_id = $2 AND s.deleted_at IS NULL
          AND a.deletion_scheduled_at IS NULL`,
      [studentId, instituteId],
    );
    if (!student) return null;

    const [education, experiences, skills] = await Promise.all([
      db.query<EducationQueryRow>(
        `SELECT id, level, board, stream, course_id, course_name, passing_year,
                score_type, score_value, score_scale, active_backlogs
           FROM educations WHERE student_id = $1`,
        [studentId],
      ),
      db.query<ExperienceQueryRow>(
        `SELECT id, organization, job_title, start_date, end_date, is_current, description
           FROM experiences WHERE student_id = $1 ORDER BY start_date DESC`,
        [studentId],
      ),
      db.query<{ id: string; name: string; active: boolean }>(
        `SELECT k.id, k.name, k.active
           FROM student_skills sk JOIN skills k ON k.id = sk.skill_id
          WHERE sk.student_id = $1 ORDER BY k.name ASC`,
        [studentId],
      ),
    ]);

    return {
      id: student.id,
      fullName: student.full_name,
      rollNumber: student.roll_number,
      email: student.email,
      dateOfBirth: student.date_of_birth ?? null,
      gender: student.gender ?? null,
      phone: student.phone ?? null,
      city: student.city ?? null,
      state: student.state ?? null,
      linkedin: student.linkedin ?? null,
      github: student.github ?? null,
      portfolio: student.portfolio ?? null,
      resumeUrl: student.resume_url ?? null,
      emailNotifications: student.email_notifications !== false,
      createdAt: iso(student.created_at) as string,
      updatedAt: iso(student.updated_at ?? student.created_at) as string,
      education: education.map(toEducation),
      experiences: experiences.map(toExperience),
      skills: skills.map((skill) => ({ id: skill.id, name: skill.name, active: skill.active !== false })),
    };
  },

  async updateProfile(studentId: string, instituteId: string, props: Record<string, unknown>): Promise<void> {
    invalidateEvaluation(instituteId);
    const entries = Object.entries(props).filter(([key]) => key in STUDENT_COLUMNS);
    if (entries.length === 0) return;

    const params: unknown[] = [studentId, instituteId];
    const assignments = entries.map(([key, value]) => {
      params.push(value ?? null);
      return `${STUDENT_COLUMNS[key]} = $${params.length}`;
    });
    params.push(nowIso());
    assignments.push(`updated_at = $${params.length}`);

    await db.execute(
      `UPDATE students SET ${assignments.join(', ')}
        WHERE id = $1 AND institute_id = $2 AND deleted_at IS NULL`,
      params,
    );
  },

  /** Marks the one-time setup as done. */
  async markOnboardingComplete(studentId: string, instituteId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    const changed = await db.execute(
      `UPDATE accounts a
          SET onboarding_completed_at = $3, updated_at = $3
         FROM students s
        WHERE s.account_id = a.id AND s.id = $1 AND s.institute_id = $2`,
      [studentId, instituteId, now],
    );
    return changed > 0;
  },

  /** Corrects a registration number. Scheduled students are edited through restore first. */
  async updateRollNumber(
    studentId: string,
    instituteId: string,
    rollNumber: string,
    rollNumberKey: string,
  ): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const changed = await db.execute(
      `UPDATE students SET roll_number = $3, roll_number_key = $4, updated_at = $5
        WHERE id = $1 AND institute_id = $2 AND deleted_at IS NULL`,
      [studentId, instituteId, rollNumber, rollNumberKey, nowIso()],
    );
    return changed > 0;
  },

  async upsertEducation(
    studentId: string,
    instituteId: string,
    level: EducationLevel,
    props: Record<string, unknown>,
  ): Promise<void> {
    invalidateEvaluation(instituteId);
    const now = nowIso();
    const columns = Object.entries(props).filter(([key]) => key in EDUCATION_COLUMNS);
    const names = ['id', 'student_id', 'level', 'created_at', 'updated_at', ...columns.map(([key]) => EDUCATION_COLUMNS[key]!)];
    const values: unknown[] = [newId('edu'), studentId, level, now, now, ...columns.map(([, value]) => value ?? null)];
    const placeholders = values.map((_, index) => `$${index + 1}`);
    const updates = [...columns.map(([key]) => EDUCATION_COLUMNS[key]!), 'updated_at']
      .map((column) => `${column} = EXCLUDED.${column}`)
      .join(', ');

    await db.execute(
      `INSERT INTO educations (${names.join(', ')})
       VALUES (${placeholders.join(', ')})
       ON CONFLICT (student_id, level) DO UPDATE SET ${updates}`,
      values,
    );
  },

  async deleteEducation(studentId: string, instituteId: string, level: EducationLevel): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const changed = await db.execute(
      `DELETE FROM educations e
        USING students s
        WHERE e.student_id = s.id AND s.id = $1 AND s.institute_id = $2 AND e.level = $3`,
      [studentId, instituteId, level],
    );
    return changed > 0;
  },

  async addExperience(studentId: string, instituteId: string, props: Record<string, unknown>): Promise<string> {
    invalidateEvaluation(instituteId);
    const id = newId('exp');
    await db.execute(
      `INSERT INTO experiences (id, student_id, organization, job_title, start_date, end_date,
                                is_current, description, created_at, updated_at)
       SELECT $1, s.id, $3, $4, $5, $6, $7, $8, $9, $9
         FROM students s
        WHERE s.id = $2 AND s.institute_id = $10 AND s.deleted_at IS NULL`,
      [
        id,
        studentId,
        props.organization ?? null,
        props.jobTitle ?? null,
        props.startDate ?? null,
        props.endDate ?? null,
        props.isCurrent === true,
        props.description ?? null,
        nowIso(),
        instituteId,
      ],
    );
    return id;
  },

  async updateExperience(
    studentId: string,
    instituteId: string,
    experienceId: string,
    props: Record<string, unknown>,
  ): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const entries = Object.entries(props).filter(([key]) => key in EXPERIENCE_COLUMNS);
    if (entries.length === 0) return false;

    const params: unknown[] = [experienceId, studentId, instituteId];
    const assignments = entries.map(([key, value]) => {
      params.push(value ?? null);
      return `${EXPERIENCE_COLUMNS[key]} = $${params.length}`;
    });
    params.push(nowIso());
    assignments.push(`updated_at = $${params.length}`);

    const changed = await db.execute(
      `UPDATE experiences x
          SET ${assignments.join(', ')}
         FROM students s
        WHERE x.student_id = s.id AND x.id = $1 AND s.id = $2 AND s.institute_id = $3`,
      params,
    );
    return changed > 0;
  },

  async deleteExperience(studentId: string, instituteId: string, experienceId: string): Promise<boolean> {
    invalidateEvaluation(instituteId);
    const changed = await db.execute(
      `DELETE FROM experiences x
        USING students s
        WHERE x.student_id = s.id AND x.id = $1 AND s.id = $2 AND s.institute_id = $3`,
      [experienceId, studentId, instituteId],
    );
    return changed > 0;
  },

  /**
   * Only skills from the student's own institute can be attached, which stops a
   * crafted payload from linking a student to another institute's catalogue.
   */
  async setSkills(studentId: string, instituteId: string, skillIds: string[]): Promise<number> {
    invalidateEvaluation(instituteId);
    return withTransaction(async (tx) => {
      const owns = await tx.queryOne<{ id: string }>(
        'SELECT id FROM students WHERE id = $1 AND institute_id = $2 AND deleted_at IS NULL',
        [studentId, instituteId],
      );
      if (!owns) return 0;

      await tx.execute('DELETE FROM student_skills WHERE student_id = $1', [studentId]);
      if (skillIds.length === 0) return 0;

      const inserted = await tx.query<{ skill_id: string }>(
        `INSERT INTO student_skills (student_id, skill_id)
         SELECT $1, k.id FROM skills k
          WHERE k.id = ANY($2::text[]) AND k.institute_id = $3
         ON CONFLICT DO NOTHING
         RETURNING skill_id`,
        [studentId, skillIds, instituteId],
      );
      return inserted.length;
    });
  },

  async count(instituteId: string, filters: { q: string; includePending?: boolean }): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM students s
         JOIN accounts a ON a.id = s.account_id
        WHERE s.institute_id = $1 AND s.deleted_at IS NULL
          AND ($2 = true OR a.deletion_scheduled_at IS NULL)
          AND ($3 = '' OR lower(s.full_name) LIKE '%' || lower($3) || '%'
               OR lower(a.email) LIKE '%' || lower($3) || '%'
               OR lower(s.roll_number) LIKE '%' || lower($3) || '%')`,
      [instituteId, filters.includePending === true, filters.q],
    );
    return row?.total ?? 0;
  },

  /** Students the institute has scheduled for removal. */
  async countLeaving(instituteId: string): Promise<number> {
    const row = await db.queryOne<{ total: number }>(
      `SELECT count(*)::int AS total
         FROM students s
         JOIN accounts a ON a.id = s.account_id
        WHERE s.institute_id = $1 AND s.deleted_at IS NULL AND a.deletion_scheduled_at IS NOT NULL`,
      [instituteId],
    );
    return row?.total ?? 0;
  },

  /**
   * The institute's student list. Students scheduled for deletion stay in it —
   * the institute has to be able to find and restore them — and are flagged.
   */
  async list(instituteId: string, filters: StudentListFilters): Promise<StudentListRow[]> {
    const skip = (filters.page - 1) * filters.pageSize;
    const rows = await db.query<{
      id: string;
      full_name: string;
      roll_number: string;
      email: string;
      city: string | null;
      state: string | null;
      created_at: Date;
      deletion_scheduled_at: Date | null;
      course_name: string | null;
      passing_year: number | null;
      score_type: string | null;
      score_value: number | null;
      score_scale: number | null;
      active_backlogs: number | null;
      skill_count: number;
    }>(
      `SELECT s.id, s.full_name, s.roll_number, a.email, s.city, s.state, s.created_at,
              a.deletion_scheduled_at,
              e.course_name, e.passing_year, e.score_type, e.score_value, e.score_scale, e.active_backlogs,
              (SELECT count(*)::int FROM student_skills sk WHERE sk.student_id = s.id) AS skill_count
         FROM students s
         JOIN accounts a ON a.id = s.account_id
         LEFT JOIN educations e ON e.student_id = s.id AND e.level = 'ONGOING'
        WHERE s.institute_id = $1 AND s.deleted_at IS NULL
          AND ($2 = '' OR lower(s.full_name) LIKE '%' || lower($2) || '%'
               OR lower(a.email) LIKE '%' || lower($2) || '%'
               OR lower(s.roll_number) LIKE '%' || lower($2) || '%')
        ORDER BY lower(s.roll_number_key) ASC NULLS LAST, s.full_name ASC
        LIMIT $3 OFFSET $4`,
      [instituteId, filters.q, filters.pageSize, skip],
    );

    return rows.map((row) => ({
      student: {
        id: row.id,
        fullName: row.full_name,
        rollNumber: row.roll_number,
        email: row.email,
        city: row.city ?? null,
        state: row.state ?? null,
        createdAt: iso(row.created_at) as string,
        deletionScheduledAt: iso(row.deletion_scheduled_at),
      },
      pendingDeletion: row.deletion_scheduled_at !== null,
      ongoing:
        row.course_name === null && row.passing_year === null && row.score_value === null && row.active_backlogs === null
          ? null
          : {
              courseName: row.course_name ?? null,
              passingYear: numOrNull(row.passing_year),
              scoreType: row.score_type ?? null,
              scoreValue: numOrNull(row.score_value),
              scoreScale: numOrNull(row.score_scale),
              activeBacklogs: numOrNull(row.active_backlogs),
            },
      skillCount: row.skill_count ?? 0,
    }));
  },

  /** A student the institute has scheduled for deletion, with identity only. */
  async getPendingStudent(
    instituteId: string,
    studentId: string,
  ): Promise<{
    id: string;
    fullName: string;
    rollNumber: string;
    email: string;
    createdAt: string;
    deletionScheduledAt: string | null;
    deletionRequestedByName: string | null;
    deletionRequestedAt: string | null;
  } | null> {
    const row = await db.queryOne<{
      id: string;
      full_name: string;
      roll_number: string;
      email: string;
      created_at: Date;
      deletion_scheduled_at: Date | null;
      requested_by_name: string | null;
      deletion_requested_at: Date | null;
    }>(
      `SELECT s.id, s.full_name, s.roll_number, a.email, s.created_at, a.deletion_scheduled_at,
              ia.full_name AS requested_by_name, a.deletion_requested_at
         FROM students s
         JOIN accounts a ON a.id = s.account_id
         LEFT JOIN institute_admins ia ON ia.account_id = a.deletion_requested_by
        WHERE s.id = $1 AND s.institute_id = $2 AND s.deleted_at IS NULL
          AND a.deletion_scheduled_at IS NOT NULL`,
      [studentId, instituteId],
    );
    if (!row) return null;
    return {
      id: row.id,
      fullName: row.full_name,
      rollNumber: row.roll_number,
      email: row.email,
      createdAt: iso(row.created_at) as string,
      deletionScheduledAt: iso(row.deletion_scheduled_at),
      deletionRequestedByName: row.requested_by_name ?? null,
      deletionRequestedAt: iso(row.deletion_requested_at),
    };
  },

  async listForEvaluation(instituteId: string, limit = 2000): Promise<EvaluationStudentRow[]> {
    const students = await db.query<{
      id: string;
      full_name: string;
      roll_number: string;
      email: string;
      gender: StudentProfile['gender'];
      email_notifications: boolean;
    }>(
      `SELECT s.id, s.full_name, s.roll_number, a.email, s.gender, a.email_notifications
         FROM students s
         JOIN accounts a ON a.id = s.account_id
        WHERE s.institute_id = $1 AND s.deleted_at IS NULL AND a.deletion_scheduled_at IS NULL
        ORDER BY s.full_name ASC
        LIMIT $2`,
      [instituteId, limit],
    );
    if (students.length === 0) return [];

    const ids = students.map((student) => student.id);
    const [education, experiences, skills] = await Promise.all([
      db.query<EducationQueryRow & { student_id: string }>(
        `SELECT student_id, id, level, board, stream, course_id, course_name, passing_year,
                score_type, score_value, score_scale, active_backlogs
           FROM educations WHERE student_id = ANY($1::text[])`,
        [ids],
      ),
      db.query<ExperienceQueryRow & { student_id: string }>(
        `SELECT student_id, id, organization, job_title, start_date, end_date, is_current, description
           FROM experiences WHERE student_id = ANY($1::text[])`,
        [ids],
      ),
      db.query<{ student_id: string; id: string; name: string }>(
        `SELECT sk.student_id, k.id, k.name
           FROM student_skills sk JOIN skills k ON k.id = sk.skill_id
          WHERE sk.student_id = ANY($1::text[])`,
        [ids],
      ),
    ]);

    const byStudent = <T extends { student_id: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const row of rows) {
        const list = map.get(row.student_id) ?? [];
        list.push(row);
        map.set(row.student_id, list);
      }
      return map;
    };

    const educationMap = byStudent(education);
    const experienceMap = byStudent(experiences);
    const skillMap = byStudent(skills);

    return students.map((student) => ({
      id: student.id,
      fullName: student.full_name,
      rollNumber: student.roll_number,
      email: student.email,
      gender: student.gender ?? null,
      emailNotifications: student.email_notifications !== false,
      education: (educationMap.get(student.id) ?? []).map(toEducation),
      experiences: (experienceMap.get(student.id) ?? []).map(toExperience),
      skills: (skillMap.get(student.id) ?? []).map((skill) => ({ id: skill.id, name: skill.name })),
    }));
  },

  async shortlistHistory(studentId: string, instituteId: string): Promise<StudentShortlistHistoryItem[]> {
    const rows = await db.query<{
      role_id: string;
      role_title: string;
      request_id: string;
      request_title: string;
      recruiter_name: string | null;
      status: 'DRAFT' | 'DISPATCHED';
      shortlisted_at: Date;
      dispatched_at: Date | null;
      notification_read_at: Date | null;
    }>(
      `SELECT j.id AS role_id, j.title AS role_title, h.id AS request_id, h.title AS request_title,
              rec.company_name AS recruiter_name,
              sl.status, sl.shortlisted_at, sl.dispatched_at, sl.notification_read_at
         FROM shortlists sl
         JOIN job_roles j ON j.id = sl.role_id
         JOIN hiring_requests h ON h.id = j.request_id
         JOIN recruiters rec ON rec.id = h.recruiter_id
        WHERE sl.student_id = $1 AND sl.institute_id = $2
        ORDER BY sl.shortlisted_at DESC`,
      [studentId, instituteId],
    );

    return rows.map((row) => ({
      roleId: row.role_id,
      roleTitle: row.role_title,
      requestId: row.request_id,
      requestTitle: row.request_title,
      recruiterName: row.recruiter_name ?? '',
      status: row.status,
      shortlistedAt: iso(row.shortlisted_at) as string,
      dispatchedAt: iso(row.dispatched_at),
      notificationReadAt: iso(row.notification_read_at),
    }));
  },
};
