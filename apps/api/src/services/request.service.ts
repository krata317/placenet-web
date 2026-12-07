import type { HiringRequest, JobCriteria, RequestGroup, RequestStatus, SkillOption } from '@placenet/shared';
import { requestRepository, type RequestInput } from '../repositories/request.repository';
import { skillRepository } from '../repositories/skill.repository';
import { courseRepository } from '../repositories/course.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { accountRepository } from '../repositories/account.repository';
import { announcementRepository } from '../repositories/announcement.repository';
import { badRequest, conflict, notFound } from '../lib/errors';
import { canEdit, canSubmit, requiresNote, resolveReviewTransition, statusText, type ReviewAction } from './requestWorkflow';
import { emailService } from './email.service';

export interface RequestBody {
  title: string;
  description: string;
  location: string | null;
  employmentType: string | null;
  registrationUrl: string;
  assessmentInstructions: string | null;
  criteria: JobCriteria;
  skillIds: string[];
}

/**
 * A recruiter asks for a minimum score; the score system itself is the
 * institute's. Filling it here means every request addressed to one institute
 * is measured in the same units, and the client never has to know the scale.
 */
function applyInstituteScoring(
  institute: { scoreType: 'PERCENTAGE' | 'CGPA'; scoreScale: number | null },
  criteria: JobCriteria,
): JobCriteria {
  const value = criteria.minCourseScore;
  if (value === null) {
    return { ...criteria, courseScoreType: null, courseScoreScale: null };
  }
  if (institute.scoreType === 'PERCENTAGE' && value > 100) {
    throw badRequest('A minimum percentage cannot be more than 100');
  }
  if (institute.scoreType === 'CGPA') {
    if (!institute.scoreScale) {
      throw badRequest('This institute has not set a CGPA scale yet, so a minimum CGPA cannot be checked.');
    }
    if (value > institute.scoreScale) {
      throw badRequest(`A minimum CGPA cannot be more than ${institute.scoreScale} at this institute`);
    }
  }
  return {
    ...criteria,
    courseScoreType: institute.scoreType,
    courseScoreScale: institute.scoreType === 'CGPA' ? institute.scoreScale : null,
  };
}

async function validateCatalogue(instituteId: string, criteria: JobCriteria, skillIds: string[]): Promise<void> {
  if (skillIds.length > 0) {
    const skills = await skillRepository.findManyByIds(skillIds);
    if (skills.length !== new Set(skillIds).size) {
      throw badRequest('Some of those skills are no longer in the catalogue.');
    }
  }

  const courseIds = [...new Set(criteria.allowedCourseIds)];
  if (courseIds.length === 0) return;

  const courses = await courseRepository.findManyByIds(courseIds, instituteId);
  const known = new Set(courses.map((course) => course.id));
  const unknownCourses = courseIds.filter((id) => !known.has(id));
  if (unknownCourses.length > 0) {
    throw badRequest('Some of those courses are no longer available.');
  }
  const inactiveCourses = courses.filter((course) => !course.active);
  if (inactiveCourses.length > 0) {
    throw badRequest(`These courses are no longer offered by the institute: ${inactiveCourses.map((course) => course.name).join(', ')}`);
  }
}

const systemLine = (note: string | null): string => (note ? `\n\nNote: ${note}` : '');

/** Emails are best effort: they must never undo a committed database change. */
async function notifyInstituteOfSubmission(request: HiringRequest): Promise<void> {
  try {
    const admin = await accountRepository.findAdminForInstitute(request.instituteId);
    // A missing name means the counterparty has been deleted; there is nobody to tell.
    if (!admin || !request.instituteName || !request.recruiterName) return;
    await emailService.notifyInstituteNewRequest({
      to: admin.email,
      enabled: admin.emailNotifications,
      instituteName: request.instituteName,
      recruiterName: request.recruiterName,
      requestTitle: request.title,
      requestId: request.id,
    });
  } catch {
    // Logged inside the email service.
  }
}

async function notifyRecruiterOfSubmission(request: HiringRequest): Promise<void> {
  try {
    const recruiter = await accountRepository.findById('RECRUITER', request.recruiterId);
    if (!recruiter || !request.instituteName || !request.recruiterName) return;
    await emailService.notifyRecruiterSubmitted({
      to: recruiter.email,
      enabled: recruiter.emailNotifications,
      recruiterName: request.recruiterName,
      instituteName: request.instituteName,
      requestTitle: request.title,
      requestId: request.id,
    });
  } catch {
    // Logged inside the email service.
  }
}

/** Opens the recruiter <-> institute conversation and writes the first line. */
async function openConversation(request: HiringRequest, body: string): Promise<void> {
  const channelId = await announcementRepository.openRecruiterChannel(
    request.id,
    request.recruiterId,
    request.instituteId,
  );
  await announcementRepository.post(channelId, null, 'SYSTEM', body);
}

const toRequestInput = (body: RequestBody, criteria: JobCriteria): RequestInput => ({
  title: body.title,
  description: body.description,
  location: body.location,
  employmentType: body.employmentType,
  registrationUrl: body.registrationUrl,
  assessmentInstructions: body.assessmentInstructions,
  criteria,
});

/** Attaches the channels this viewer can see to a page of requests. */
async function withChannels(requests: HiringRequest[], accountId: string): Promise<HiringRequest[]> {
  if (requests.length === 0) return requests;
  const map = await announcementRepository.channelsForRequests(
    requests.map((request) => request.id),
    accountId,
  );
  return requests.map((request) => ({ ...request, channels: map.get(request.id) ?? [] }));
}

export const requestService = {
  async create(recruiterId: string, input: RequestBody & { instituteId: string }, submit: boolean): Promise<HiringRequest> {
    const institute = await instituteRepository.findById(input.instituteId);
    if (!institute || !institute.active) {
      throw badRequest('Choose a registered institute for this request.');
    }

    const criteria = applyInstituteScoring(institute, input.criteria);
    await validateCatalogue(institute.id, criteria, input.skillIds);

    const requestId = await requestRepository.create({
      recruiterId,
      instituteId: institute.id,
      data: toRequestInput(input, criteria),
      skillIds: input.skillIds,
      status: submit ? 'SUBMITTED' : 'DRAFT',
    });

    const created = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!created) throw notFound('Hiring request could not be loaded after creation');

    if (submit) {
      await openConversation(
        created,
        `${created.recruiterName ?? 'The recruiter'} sent this request to ${created.instituteName ?? 'the institute'}.`,
      );
      await notifyInstituteOfSubmission(created);
      await notifyRecruiterOfSubmission(created);
    }

    return withChannels([created], recruiterId).then((items) => items[0]);
  },

  /** Saves the edits. The caller re-reads the request, because submitting it is a separate step. */
  async update(recruiterId: string, requestId: string, input: RequestBody): Promise<void> {
    const existing = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!existing) throw notFound("We couldn't find that request.");
    if (existing.instituteDeleted) {
      throw conflict('This institute no longer exists on the platform, so the request is read-only.');
    }
    if (!canEdit(existing.status)) {
      throw conflict(`This request is ${statusText(existing.status)} and can no longer be edited`);
    }

    const institute = await instituteRepository.findById(existing.instituteId);
    if (!institute) throw badRequest('That institute is no longer available.');

    const criteria = applyInstituteScoring(institute, input.criteria);
    await validateCatalogue(existing.instituteId, criteria, input.skillIds);
    await requestRepository.update({
      requestId,
      recruiterId,
      data: toRequestInput(input, criteria),
      skillIds: input.skillIds,
    });
  },

  async submit(recruiterId: string, requestId: string): Promise<HiringRequest> {
    const existing = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!existing) throw notFound("We couldn't find that request.");
    if (existing.instituteDeleted) {
      throw conflict('This institute no longer exists on the platform, so the request is read-only.');
    }
    if (!canSubmit(existing.status)) {
      throw conflict(`This request is already ${statusText(existing.status)}`);
    }

    await requestRepository.submit({ requestId, recruiterId, previousStatus: existing.status });

    const updated = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!updated) throw notFound("We couldn't find that request.");

    if (existing.status === 'CHANGES_REQUESTED') {
      await openConversation(updated, `${updated.recruiterName ?? 'The recruiter'} updated the request and sent it again.`);
    } else {
      await openConversation(
        updated,
        `${updated.recruiterName ?? 'The recruiter'} sent this request to ${updated.instituteName ?? 'the institute'}.`,
      );
    }
    await notifyInstituteOfSubmission(updated);
    await notifyRecruiterOfSubmission(updated);
    return withChannels([updated], recruiterId).then((items) => items[0]);
  },

  async remove(recruiterId: string, requestId: string): Promise<void> {
    const existing = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!existing) throw notFound("We couldn't find that request.");
    if (existing.status !== 'DRAFT') {
      throw conflict('Only draft requests can be deleted');
    }
    const removed = await requestRepository.deleteDraft(requestId, recruiterId);
    if (!removed) throw notFound("We couldn't find that request.");
  },

  async review(
    adminId: string,
    instituteId: string,
    requestId: string,
    action: ReviewAction,
    note: string | null,
  ): Promise<HiringRequest> {
    const existing = await requestRepository.getForInstitute(requestId, instituteId);
    if (!existing) throw notFound("We couldn't find that request.");
    if (existing.recruiterDeleted) {
      throw conflict('This recruiter no longer exists on the platform, so the request is read-only.');
    }

    const resolved = resolveReviewTransition(action, existing.status);
    if (!resolved.ok) throw conflict(resolved.reason);
    if (requiresNote(action) && !note) {
      throw badRequest(
        action === 'REJECT'
          ? 'Add a short note so the recruiter understands why the request was rejected'
          : 'Describe the changes the recruiter needs to make',
      );
    }

    await requestRepository.review({
      requestId,
      instituteId,
      adminId,
      status: resolved.transition.to,
      previousStatus: existing.status,
      action: resolved.transition.event,
      note,
    });

    const updated = await requestRepository.getForInstitute(requestId, instituteId);
    if (!updated) throw notFound("We couldn't find that request.");

    // The decision is also the first thing the recruiter reads in the chat.
    const channelId = await announcementRepository.openRecruiterChannel(requestId, updated.recruiterId, instituteId);
    const instituteLabel = updated.instituteName ?? 'The placement cell';
    if (action === 'APPROVE') {
      await announcementRepository.post(
        channelId,
        null,
        'SYSTEM',
        `${instituteLabel} approved this request. Shortlisting is now open.`,
      );
    } else if (action === 'REJECT') {
      await announcementRepository.post(
        channelId,
        null,
        'SYSTEM',
        `${instituteLabel} rejected this request.${systemLine(note)}`,
      );
      await announcementRepository.closeForRequest(requestId);
    } else {
      await announcementRepository.post(
        channelId,
        null,
        'SYSTEM',
        `${instituteLabel} asked for changes.${systemLine(note)}`,
      );
    }

    try {
      const recruiter = await accountRepository.findById('RECRUITER', updated.recruiterId);
      if (recruiter && updated.instituteName) {
        await emailService.notifyRecruiterStatus({
          to: recruiter.email,
          enabled: recruiter.emailNotifications,
          instituteName: updated.instituteName,
          requestTitle: updated.title,
          statusLabel: statusText(updated.status),
          note: updated.reviewNote,
          requestId: updated.id,
        });
      }
    } catch {
      // Logged inside the email service.
    }

    return withChannels([updated], adminId).then((items) => items[0]);
  },

  async listForRecruiter(recruiterId: string, group: RequestGroup | null): Promise<HiringRequest[]> {
    return withChannels(await requestRepository.listForRecruiter(recruiterId, group), recruiterId);
  },

  async listForInstitute(
    instituteId: string,
    accountId: string,
    group: RequestGroup | null,
    q = '',
  ): Promise<HiringRequest[]> {
    return withChannels(await requestRepository.listForInstitute(instituteId, group, q.trim().toLowerCase()), accountId);
  },

  async listForStudent(studentId: string, instituteId: string, group: RequestGroup | null): Promise<HiringRequest[]> {
    return withChannels(await requestRepository.listForStudent(studentId, instituteId, group), studentId);
  },

  async getForInstitute(requestId: string, instituteId: string, accountId: string): Promise<HiringRequest> {
    const request = await requestRepository.getForInstitute(requestId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    return withChannels([request], accountId).then((items) => items[0]);
  },

  async getForRecruiter(requestId: string, recruiterId: string): Promise<HiringRequest> {
    const request = await requestRepository.getForRecruiter(requestId, recruiterId);
    if (!request) throw notFound("We couldn't find that request.");
    return withChannels([request], recruiterId).then((items) => items[0]);
  },

  async getForStudent(requestId: string, studentId: string, instituteId: string): Promise<HiringRequest> {
    const request = await requestRepository.getForStudent(requestId, studentId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    return withChannels([request], studentId).then((items) => items[0]);
  },

  /** Used by the shortlist page header, without the channel lookup. */
  async requireForInstitute(requestId: string, instituteId: string): Promise<HiringRequest> {
    const request = await requestRepository.getForInstitute(requestId, instituteId);
    if (!request) throw notFound("We couldn't find that request.");
    return request;
  },

  /** Skills of a request, resolved for the compare view. */
  async skillOptions(request: HiringRequest): Promise<SkillOption[]> {
    return request.skills;
  },

  statusLabel: (status: RequestStatus): string => statusText(status),
};
