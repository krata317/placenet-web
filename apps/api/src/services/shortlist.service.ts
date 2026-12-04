import type { CandidateListResult, ShortlistStatus } from '@placenet/shared';
import { requestRepository } from '../repositories/request.repository';
import { studentRepository } from '../repositories/student.repository';
import { skillRepository } from '../repositories/skill.repository';
import { courseRepository } from '../repositories/course.repository';
import { shortlistRepository } from '../repositories/shortlist.repository';
import { buildCourseNameMap, buildSkillNameMap, evaluateCandidate } from './eligibility.service';
import { getEvaluationRows } from '../lib/evaluationCache';
import { badRequest, conflict, notFound } from '../lib/errors';
import { emailService } from './email.service';
import { logger } from '../lib/logger';

/** One candidate pass evaluates at most this many students. */
const EVALUATION_LIMIT = 5000;

const composeMessage = (params: {
  recruiterName: string;
  roleTitle: string;
  assessmentInstructions: string | null;
  adminMessage: string | null;
}): string => {
  const parts = [
    `The placement cell has shortlisted you for the role of ${params.roleTitle} at ${params.recruiterName}.`,
  ];
  if (params.assessmentInstructions) {
    parts.push(`Assessment details from the recruiter: ${params.assessmentInstructions}`);
  }
  if (params.adminMessage) {
    parts.push(params.adminMessage);
  }
  parts.push(
    'This notification records an institute nomination. It is not a job offer — use the registration link below to complete the recruiter’s own application process.',
  );
  return parts.join('\n\n');
};

export const shortlistService = {
  async getRoleContext(roleId: string, instituteId: string) {
    const context = await requestRepository.getRoleContext(roleId, instituteId);
    if (!context) throw notFound("We couldn't find that role.");
    return context;
  },

  /**
   * One pass over the matching students. The cap protects memory; when a search
   * matches more, the response says so instead of silently dropping rows.
   */
  async getCandidates(
    roleId: string,
    instituteId: string,
    options: { eligibleOnly: boolean; q: string; page: number; pageSize: number },
  ): Promise<CandidateListResult> {
    const context = await this.getRoleContext(roleId, instituteId);
    const [skills, courses, allStudents, shortlist] = await Promise.all([
      skillRepository.list(instituteId, { q: '', activeOnly: false }),
      courseRepository.list(instituteId, { q: '', activeOnly: false }),
      getEvaluationRows(instituteId, () => studentRepository.listForEvaluation(instituteId, EVALUATION_LIMIT + 1)),
      shortlistRepository.listForRole(roleId, instituteId),
    ]);

    // Search runs against the cached rows, so paging or re-searching does not
    // read the graph again.
    const needle = options.q.trim().toLowerCase();
    const matched = needle
      ? allStudents.filter(
          (student) =>
            student.fullName.toLowerCase().includes(needle) ||
            student.email.toLowerCase().includes(needle) ||
            student.rollNumber.toLowerCase().includes(needle),
        )
      : allStudents;

    const truncated = matched.length > EVALUATION_LIMIT;
    const evaluated = truncated ? matched.slice(0, EVALUATION_LIMIT) : matched;

    const nameMap = buildSkillNameMap(skills);
    const courseMap = buildCourseNameMap(courses);
    const shortlistMap = new Map<string, ShortlistStatus>(shortlist.map((entry) => [entry.studentId, entry.status as ShortlistStatus]));

    const evaluations = evaluated.map((student) => {
      const evaluation = evaluateCandidate(student, context.role.criteria, nameMap, courseMap);
      return { ...evaluation, shortlistStatus: shortlistMap.get(student.id) ?? null };
    });

    const eligibleCount = evaluations.filter((evaluation) => evaluation.eligible).length;
    const filtered = options.eligibleOnly ? evaluations.filter((evaluation) => evaluation.eligible) : evaluations;
    filtered.sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.fullName.localeCompare(b.fullName));

    const pageSize = Math.min(Math.max(options.pageSize, 1), 100);
    const page = Math.max(options.page, 1);
    const start = (page - 1) * pageSize;

    return {
      role: context.role,
      request: {
        id: context.request.id,
        title: context.request.title,
        status: context.request.status,
        assessmentInstructions: context.request.assessmentInstructions,
      },
      recruiter: context.recruiter,
      recruiterDeleted: context.recruiterDeleted,
      candidates: filtered.slice(start, start + pageSize),
      totalStudents: evaluated.length,
      eligibleCount,
      shortlistCount: shortlist.length,
      page,
      pageSize,
      truncated,
      evaluationLimit: EVALUATION_LIMIT,
    };
  },

  async saveShortlist(roleId: string, instituteId: string, studentIds: string[], adminId: string) {
    const context = await this.getRoleContext(roleId, instituteId);
    if (context.recruiterDeleted) {
      throw conflict('This recruiter no longer exists on the platform, so the role is read-only.');
    }
    if (context.request.status !== 'APPROVED') {
      throw conflict('Only approved hiring requests can be shortlisted');
    }
    const requested = [...new Set(studentIds)];
    // Students who deleted their account cannot be shortlisted again; they are
    // dropped here rather than failing the whole save with a confusing error.
    const deleted = await shortlistRepository.findDeletedStudentIds(requested, instituteId);
    const unique = requested.filter((id) => !deleted.includes(id));
    const saved = await shortlistRepository.replaceShortlist(roleId, instituteId, unique, adminId);
    if (saved !== unique.length) {
      throw badRequest('One or more selected students are not part of this institute');
    }
    return { count: saved, entries: await shortlistRepository.listForRole(roleId, instituteId) };
  },

  async dispatch(input: { roleId: string; instituteId: string; studentIds: string[]; adminId: string; message: string | null }) {
    const context = await this.getRoleContext(input.roleId, input.instituteId);
    if (context.recruiterDeleted) {
      throw conflict('This recruiter no longer exists on the platform, so the role is read-only.');
    }
    if (context.request.status !== 'APPROVED') {
      throw conflict('Only approved hiring requests can be dispatched');
    }
    if (context.role.shortlistStatus === 'DISPATCHED') {
      throw conflict('This role has already been dispatched. Notifications were not sent again.');
    }

    const requested = [...new Set(input.studentIds)];
    const deleted = await shortlistRepository.findDeletedStudentIds(requested, input.instituteId);
    const unique = requested.filter((id) => !deleted.includes(id));
    if (unique.length === 0) {
      throw badRequest('Select at least one student to notify');
    }

    const [skills, courses, students] = await Promise.all([
      skillRepository.list(input.instituteId, { q: '', activeOnly: false }),
      courseRepository.list(input.instituteId, { q: '', activeOnly: false }),
      getEvaluationRows(input.instituteId, () =>
        studentRepository.listForEvaluation(input.instituteId, EVALUATION_LIMIT + 1),
      ),
    ]);
    const nameMap = buildSkillNameMap(skills);
    const courseMap = buildCourseNameMap(courses);
    const byId = new Map(students.map((student) => [student.id, student]));

    const missingStudents = unique.filter((id) => !byId.has(id));
    if (missingStudents.length > 0) {
      throw badRequest('One or more selected students are not part of this institute');
    }

    const ineligible = unique
      .map((id) => evaluateCandidate(byId.get(id) as (typeof students)[number], context.role.criteria, nameMap, courseMap))
      .filter((evaluation) => !evaluation.eligible)
      .map((evaluation) => ({ studentId: evaluation.studentId, fullName: evaluation.fullName, reasons: evaluation.reasons }));

    if (ineligible.length > 0) {
      throw conflict(
        'Eligibility was re-checked and some selected students no longer meet the role criteria. Remove them and try again.',
        { ineligible },
      );
    }

    const message = composeMessage({
      // A deleted recruiter is rejected above, so the name is present here.
      recruiterName: context.recruiter.name ?? 'the recruiter',
      roleTitle: context.role.title,
      assessmentInstructions: context.request.assessmentInstructions,
      adminMessage: input.message,
    });

    const result = await shortlistRepository.dispatch({
      roleId: input.roleId,
      instituteId: input.instituteId,
      studentIds: unique,
      adminId: input.adminId,
      title: `Shortlisted for ${context.role.title} at ${context.recruiter.name}`,
      message,
    });

    const entries = await shortlistRepository.listForRole(input.roleId, input.instituteId);

    // Optional emails go out after the database commit, and never fail the dispatch.
    await Promise.all(
      entries
        .filter((entry) => unique.includes(entry.studentId))
        .map(async (entry) => {
          const student = byId.get(entry.studentId);
          // `unique` already excludes deleted students, so a missing student or
          // email here means the record changed mid-flight.
          if (!student || !entry.email) return;
          try {
            await emailService.notifyStudentShortlist({
              to: entry.email,
              enabled: entry.emailNotifications,
              studentName: student.fullName,
              recruiterName: context.recruiter.name ?? 'the recruiter',
              roleTitle: context.role.title,
              instituteName: context.institute.name ?? 'your institute',
              message,
              registrationUrl: context.role.registrationUrl,
            });
          } catch (error) {
            logger.warn('Shortlist email failed', { reason: error instanceof Error ? error.message : String(error) });
          }
        }),
    );

    return {
      dispatched: result.dispatched,
      roleTitle: result.roleTitle,
      recruiterName: result.recruiterName,
      requestId: result.requestId,
      entries,
    };
  },

  async getShortlist(roleId: string, instituteId: string) {
    await this.getRoleContext(roleId, instituteId);
    return shortlistRepository.listForRole(roleId, instituteId);
  },
};
