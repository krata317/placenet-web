import type {
  HiringRequest,
  InstituteStats,
  InstituteStudentDetail,
  InstituteStudentListItem,
  Paginated,
  RequestGroup,
} from '@placenet/shared';
import { rollNumberKey } from '@placenet/shared';
import { studentRepository } from '../repositories/student.repository';
import { requestRepository } from '../repositories/request.repository';
import { shortlistRepository } from '../repositories/shortlist.repository';
import { courseRepository } from '../repositories/course.repository';
import { announcementRepository } from '../repositories/announcement.repository';
import { onboardingRepository } from '../repositories/onboarding.repository';
import { blacklistRepository } from '../repositories/blacklist.repository';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { calculateCompletion } from './student.service';
import { instituteRepository } from '../repositories/institute.repository';
import { emailService } from './email.service';
import { conflict, notFound } from '../lib/errors';
import { logger } from '../lib/logger';

/** `2026-01-31` rendered as `31 January 2026`, for emails and notices. */
const readableDate = (isoDate: string): string => {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const instituteAdminService = {
  /** Every count is scoped to the administrator's own institute. */
  async stats(instituteId: string, accountId: string): Promise<InstituteStats> {
    const [students, studentsLeaving, courses, requestsAwaitingReview, approvedRequests, activeRequests, unreadAnnouncements, pendingOnboarding] =
      await Promise.all([
        studentRepository.count(instituteId, { q: '' }),
        studentRepository.countLeaving(instituteId),
        courseRepository.countAll(instituteId),
        requestRepository.countForInstitute(instituteId, 'SUBMITTED'),
        requestRepository.countForInstitute(instituteId, 'APPROVED'),
        requestRepository.countActiveForInstitute(instituteId),
        announcementRepository.unreadForAccount(accountId),
        onboardingRepository.countPending(instituteId),
      ]);

    return {
      students,
      studentsLeaving,
      courses,
      requestsAwaitingReview,
      approvedRequests,
      activeRequests,
      unreadAnnouncements,
      pendingOnboarding,
    };
  },

  async listStudents(instituteId: string, filters: { q: string; page: number; pageSize: number }): Promise<Paginated<InstituteStudentListItem>> {
    // The query compares against lower-cased columns, so the needle must be
    // lower-cased too or any capital letter matches nothing.
    const q = filters.q.trim().toLowerCase();
    const [total, rows] = await Promise.all([
      studentRepository.count(instituteId, { q, includePending: true }),
      studentRepository.list(instituteId, { q, page: filters.page, pageSize: filters.pageSize }),
    ]);

    const items: InstituteStudentListItem[] = rows.map((row) => ({
      id: row.student.id,
      fullName: row.student.fullName,
      rollNumber: row.student.rollNumber,
      email: row.student.email,
      city: row.student.city ?? null,
      state: row.student.state ?? null,
      activeBacklogs: row.ongoing?.activeBacklogs ?? null,
      createdAt: row.student.createdAt,
      courseName: row.ongoing?.courseName ?? null,
      coursePassingYear: row.ongoing?.passingYear ?? null,
      courseScoreType: (row.ongoing?.scoreType ?? null) as InstituteStudentListItem['courseScoreType'],
      courseScoreValue: row.ongoing?.scoreValue ?? null,
      courseScoreScale: row.ongoing?.scoreScale ?? null,
      skillCount: row.skillCount ?? 0,
      pendingDeletion: row.pendingDeletion === true,
      deletionScheduledAt: row.student.deletionScheduledAt ?? null,
    }));

    return { items, total, page: filters.page, pageSize: filters.pageSize };
  },

  /** Every matching student, for the CSV download. */
  async exportStudents(instituteId: string, q: string): Promise<InstituteStudentListItem[]> {
    const { items } = await instituteAdminService.listStudents(instituteId, { q, page: 1, pageSize: 10000 });
    return items;
  },

  async getStudentDetail(instituteId: string, studentId: string): Promise<InstituteStudentDetail> {
    const profile = await studentRepository.getProfile(studentId, instituteId);
    if (!profile) {
      // Not an active student: either scheduled for deletion, or never existed.
      const pending = await studentRepository.getPendingStudent(instituteId, studentId);
      if (!pending) throw notFound("We couldn't find that student.");
      return {
        profile: {
          id: pending.id,
          fullName: pending.fullName,
          rollNumber: pending.rollNumber,
          email: pending.email,
          dateOfBirth: null,
          gender: null,
          phone: null,
          city: null,
          state: null,
          linkedin: null,
          github: null,
          portfolio: null,
          resumeUrl: null,
          emailNotifications: false,
          createdAt: pending.createdAt,
          updatedAt: pending.createdAt,
          education: [],
          skills: [],
          blacklist: null,
        },
        completion: { percent: 0, completed: 0, total: 0, missing: [] },
        shortlistHistory: [],
        shortlistCount: 0,
        pendingDeletion: true,
        deletionScheduledAt: pending.deletionScheduledAt,
        deletionRequestedByName: pending.deletionRequestedByName,
        deletionRequestedAt: pending.deletionRequestedAt,
      };
    }

    const [history, shortlisted] = await Promise.all([
      studentRepository.shortlistHistory(studentId, instituteId),
      shortlistRepository.countForStudent(studentId, instituteId),
    ]);
    return {
      profile,
      completion: calculateCompletion(profile),
      shortlistHistory: history,
      shortlistCount: shortlisted,
      pendingDeletion: false,
      deletionScheduledAt: null,
      deletionRequestedByName: null,
      deletionRequestedAt: null,
    };
  },

  async listRequests(instituteId: string, accountId: string, group: RequestGroup | null, q: string): Promise<HiringRequest[]> {
    const requests = await requestRepository.listForInstitute(instituteId, group, q.trim().toLowerCase());
    const channels = await announcementRepository.channelsForRequests(
      requests.map((request) => request.id),
      accountId,
    );
    return requests.map((request) => ({ ...request, channels: channels.get(request.id) ?? [] }));
  },

  /**
   * Bars a student from every shortlist until a date, or lifts an existing bar.
   * Nothing about the account changes: they can still sign in and keep their
   * profile current.
   */
  async blacklistStudent(
    instituteId: string,
    studentId: string,
    adminId: string,
    input: { days: number | null; until: string | null; notify: boolean; reason: string | null },
  ): Promise<InstituteStudentDetail> {
    const profile = await studentRepository.getProfile(studentId, instituteId);
    if (!profile) throw notFound("We couldn't find that student.");

    const saved = await blacklistRepository.upsert({
      studentId,
      instituteId,
      until: input.until,
      days: input.days,
      reason: input.reason,
      adminId,
    });
    if (!saved) throw notFound("We couldn't find that student.");

    // The candidate list is cached per institute, so it must be rebuilt.
    invalidateEvaluation(instituteId);

    if (input.notify) {
      try {
        await emailService.sendStudentBlacklisted({
          to: profile.email,
          studentName: profile.fullName,
          instituteName: (await instituteNameOf(instituteId)) ?? 'your institute',
          until: readableDate(saved.until),
          reason: input.reason,
        });
      } catch (error) {
        logger.warn('Blacklist email failed', {
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return this.getStudentDetail(instituteId, studentId);
  },

  async liftBlacklist(instituteId: string, studentId: string): Promise<InstituteStudentDetail> {
    const profile = await studentRepository.getProfile(studentId, instituteId);
    if (!profile) throw notFound("We couldn't find that student.");

    await blacklistRepository.remove(studentId, instituteId);
    invalidateEvaluation(instituteId);
    return this.getStudentDetail(instituteId, studentId);
  },

  /** Corrects a registration number on an active student. */
  async updateStudentRollNumber(instituteId: string, studentId: string, rollNumber: string): Promise<void> {
    const profile = await studentRepository.getProfile(studentId, instituteId);
    if (!profile) throw notFound("We couldn't find that student.");

    const key = rollNumberKey(rollNumber);
    if (key === rollNumberKey(profile.rollNumber)) return;

    if (await onboardingRepository.rollNumberTaken(instituteId, key)) {
      throw conflict('That registration number is already in use at this institute.');
    }

    const updated = await studentRepository.updateRollNumber(studentId, instituteId, rollNumber.trim(), key);
    if (!updated) throw notFound("We couldn't find that student.");
  },
};

/** The institute's display name, for the blacklist email. */
async function instituteNameOf(instituteId: string): Promise<string | null> {
  const institute = await instituteRepository.findById(instituteId);
  return institute?.name ?? null;
}
