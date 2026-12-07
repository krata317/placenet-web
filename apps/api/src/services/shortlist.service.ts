import type { ShortlistEntry, ShortlistPage } from '@placenet/shared';
import { requestRepository } from '../repositories/request.repository';
import { studentRepository } from '../repositories/student.repository';
import { courseRepository } from '../repositories/course.repository';
import { shortlistRepository } from '../repositories/shortlist.repository';
import { announcementRepository } from '../repositories/announcement.repository';
import { buildCourseNameMap, evaluateCandidate } from './eligibility.service';
import { getEvaluationRows } from '../lib/evaluationCache';
import { badRequest, conflict, notFound } from '../lib/errors';
import { emailService } from './email.service';
import { logger } from '../lib/logger';

/** One candidate pass evaluates at most this many students. */
const EVALUATION_LIMIT = 5000;

const composeStudentMessage = (params: {
  recruiterName: string;
  requestTitle: string;
  assessmentInstructions: string | null;
  adminMessage: string | null;
}): string => {
  const parts = [
    `The placement cell has shortlisted you for ${params.requestTitle} at ${params.recruiterName}.`,
  ];
  if (params.assessmentInstructions) {
    parts.push(`Assessment details from the recruiter: ${params.assessmentInstructions}`);
  }
  if (params.adminMessage) {
    parts.push(params.adminMessage);
  }
  parts.push('Updates from the placement cell will appear in this conversation.');
  return parts.join('\n\n');
};

export const shortlistService = {
  /**
   * The shortlist page: every student of the institute, evaluated on academics
   * only, with their current shortlist state. Sorted by roll number by default;
   * the page can re-sort without asking the server again.
   */
  async page(requestId: string, instituteId: string): Promise<ShortlistPage> {
    const request = await requestRepository.getForInstitute(requestId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");

    const [courses, students, entries] = await Promise.all([
      courseRepository.list(instituteId, { q: '', activeOnly: false }),
      getEvaluationRows(instituteId, () => studentRepository.listForEvaluation(instituteId, EVALUATION_LIMIT + 1)),
      shortlistRepository.listForRequest(requestId, instituteId),
    ]);

    const courseMap = buildCourseNameMap(courses);
    const skillIds = request.skills.map((skill) => skill.id);
    const state = new Map(entries.map((entry) => [entry.studentId, entry]));

    const candidates = students.slice(0, EVALUATION_LIMIT).map((student) => {
      const evaluation = evaluateCandidate(student, request.criteria, courseMap, skillIds);
      const entry = state.get(student.id);
      return {
        ...evaluation,
        rollNumber: student.rollNumber,
        shortlisted: Boolean(entry),
        dispatched: entry?.status === 'DISPATCHED',
      };
    });

    // Eligible first, then the institute's own ordering by registration number.
    candidates.sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        Number(b.shortlisted) - Number(a.shortlisted) ||
        a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }) ||
        a.fullName.localeCompare(b.fullName),
    );

    return {
      request,
      candidates,
      eligibleCount: candidates.filter((candidate) => candidate.eligible).length,
      shortlistedCount: candidates.filter((candidate) => candidate.shortlisted).length,
      dispatchedCount: candidates.filter((candidate) => candidate.dispatched).length,
      totalStudents: students.length,
    };
  },

  async save(requestId: string, instituteId: string, studentIds: string[], adminId: string): Promise<{ count: number; entries: ShortlistEntry[] }> {
    const request = await requestRepository.getForInstitute(requestId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    if (request.recruiterDeleted) {
      throw conflict('This recruiter no longer exists on the platform, so the request is read-only.');
    }
    if (request.status !== 'APPROVED') {
      throw conflict('Only an approved request can be shortlisted');
    }

    const requested = [...new Set(studentIds)];
    // Students who deleted their account cannot be shortlisted again; they are
    // dropped here rather than failing the whole save with a confusing error.
    const deleted = await shortlistRepository.findDeletedStudentIds(requested, instituteId);
    const unique = requested.filter((id) => !deleted.includes(id));

    const saved = await shortlistRepository.replace(requestId, instituteId, unique, adminId);
    if (saved === -1) throw notFound("We couldn't find that request.");
    if (saved === -2) throw conflict('Only an approved request can be shortlisted');
    if (saved !== unique.length) {
      throw badRequest('One or more selected students are not part of this institute');
    }
    return { count: saved, entries: await shortlistRepository.listForRequest(requestId, instituteId) };
  },

  /**
   * Sends the shortlist. This is the moment the students' channel opens: they
   * can see the request and read what the placement cell writes there.
   */
  async dispatch(input: {
    requestId: string;
    instituteId: string;
    studentIds: string[];
    adminId: string;
    message: string | null;
  }): Promise<{ dispatched: number; requestTitle: string; recruiterName: string; entries: ShortlistEntry[] }> {
    const request = await requestRepository.getForInstitute(input.requestId, input.instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    if (request.recruiterDeleted) {
      throw conflict('This recruiter no longer exists on the platform, so the request is read-only.');
    }
    if (request.status !== 'APPROVED') {
      throw conflict('Only an approved request can be dispatched');
    }

    const requested = [...new Set(input.studentIds)];
    const deleted = await shortlistRepository.findDeletedStudentIds(requested, input.instituteId);
    const unique = requested.filter((id) => !deleted.includes(id));
    if (unique.length === 0) throw badRequest('Select at least one student to notify');

    const [courses, students] = await Promise.all([
      courseRepository.list(input.instituteId, { q: '', activeOnly: false }),
      getEvaluationRows(input.instituteId, () =>
        studentRepository.listForEvaluation(input.instituteId, EVALUATION_LIMIT + 1),
      ),
    ]);
    const courseMap = buildCourseNameMap(courses);
    const byId = new Map(students.map((student) => [student.id, student]));

    const missing = unique.filter((id) => !byId.has(id));
    if (missing.length > 0) throw badRequest('One or more selected students are not part of this institute');

    const skillIds = request.skills.map((skill) => skill.id);
    const ineligible = unique
      .map((id) => evaluateCandidate(byId.get(id) as (typeof students)[number], request.criteria, courseMap, skillIds))
      .filter((evaluation) => !evaluation.eligible)
      .map((evaluation) => ({ studentId: evaluation.studentId, fullName: evaluation.fullName, reasons: evaluation.reasons }));

    if (ineligible.length > 0) {
      throw conflict(
        'Eligibility was re-checked and some selected students no longer meet the academic criteria. Remove them and try again.',
        { ineligible },
      );
    }

    const dispatched = await shortlistRepository.dispatch(input.requestId, input.instituteId, unique, input.adminId);
    if (dispatched === -1) throw notFound("We couldn't find that request.");
    if (dispatched === -2) throw conflict('Only an approved request can be dispatched');

    const studentChannel = await announcementRepository.openStudentChannel(
      input.requestId,
      input.instituteId,
      unique,
    );
    await announcementRepository.post(
      studentChannel,
      null,
      'SYSTEM',
      composeStudentMessage({
        recruiterName: request.recruiterName ?? 'the recruiter',
        requestTitle: request.title,
        assessmentInstructions: request.assessmentInstructions,
        adminMessage: input.message,
      }),
    );

    // The recruiter learns about it in their own conversation.
    const recruiterChannel = await announcementRepository.openRecruiterChannel(
      input.requestId,
      request.recruiterId,
      input.instituteId,
    );
    await announcementRepository.post(
      recruiterChannel,
      null,
      'SYSTEM',
      `${request.instituteName ?? 'The placement cell'} dispatched a shortlist of ${dispatched} student${dispatched === 1 ? '' : 's'}.`,
    );

    await requestRepository.markDispatched(input.requestId);

    const entries = await shortlistRepository.listForRequest(input.requestId, input.instituteId);

    // Optional emails go out after the commit, and never fail the dispatch.
    await Promise.all(
      entries
        .filter((entry) => unique.includes(entry.studentId) && entry.status === 'DISPATCHED')
        .map(async (entry) => {
          const student = byId.get(entry.studentId);
          if (!student || !entry.email) return;
          try {
            await emailService.notifyStudentShortlist({
              to: entry.email,
              enabled: entry.emailNotifications,
              studentName: student.fullName,
              recruiterName: request.recruiterName ?? 'the recruiter',
              roleTitle: request.title,
              instituteName: request.instituteName ?? 'your institute',
              message: input.message ?? 'The placement cell will post further details in the portal.',
              registrationUrl: request.registrationUrl,
            });
          } catch (error) {
            logger.warn('Shortlist email failed', { reason: error instanceof Error ? error.message : String(error) });
          }
        }),
    );

    return {
      dispatched,
      requestTitle: request.title,
      recruiterName: request.recruiterName ?? 'the recruiter',
      entries,
    };
  },

  async entries(requestId: string, instituteId: string): Promise<ShortlistEntry[]> {
    const request = await requestRepository.getForInstitute(requestId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    return shortlistRepository.listForRequest(requestId, instituteId);
  },
};
