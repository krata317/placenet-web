import type {
  InstituteStats,
  InstituteStudentDetail,
  InstituteStudentListItem,
  Paginated,
  RequestStatus,
} from '@placenet/shared';
import { rollNumberKey } from '@placenet/shared';
import { studentRepository } from '../repositories/student.repository';
import { requestRepository } from '../repositories/request.repository';
import { shortlistRepository } from '../repositories/shortlist.repository';
import { skillRepository } from '../repositories/skill.repository';
import { courseRepository } from '../repositories/course.repository';
import { onboardingRepository } from '../repositories/onboarding.repository';
import { calculateCompletion } from './student.service';
import { conflict, notFound } from '../lib/errors';

export const instituteAdminService = {
  /** Every count is scoped to the administrator's own institute. */
  async stats(instituteId: string): Promise<InstituteStats> {
    const [students, studentsLeaving, skills, courses, requestsAwaitingReview, approvedRequests, notificationsSent, dispatches, pendingOnboarding] =
      await Promise.all([
        studentRepository.count(instituteId, { q: '' }),
        studentRepository.countLeaving(instituteId),
        skillRepository.countAll(instituteId),
        courseRepository.countAll(instituteId),
        requestRepository.countForInstitute(instituteId, 'SUBMITTED'),
        requestRepository.countForInstitute(instituteId, 'APPROVED'),
        shortlistRepository.countNotifications(instituteId),
        shortlistRepository.countDispatchedRoles(instituteId),
        onboardingRepository.countPending(instituteId),
      ]);

    return {
      students,
      studentsLeaving,
      skills,
      courses,
      requestsAwaitingReview,
      approvedRequests,
      notificationsSent,
      dispatches,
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
      activeBacklogs: row.student.activeBacklogs ?? null,
      createdAt: row.student.createdAt,
      undergradCourse: row.undergrad?.courseName ?? null,
      undergradPassingYear: row.undergrad?.passingYear ?? null,
      undergradScoreType: (row.undergrad?.scoreType ?? null) as InstituteStudentListItem['undergradScoreType'],
      undergradScoreValue: row.undergrad?.scoreValue ?? null,
      undergradScoreScale: row.undergrad?.scoreScale ?? null,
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
          activeBacklogs: null,
          emailNotifications: false,
          createdAt: pending.createdAt,
          updatedAt: pending.createdAt,
          education: [],
          experiences: [],
          skills: [],
        },
        completion: { percent: 0, completed: 0, total: 0, missing: [] },
        shortlistHistory: [],
        notificationCount: 0,
        pendingDeletion: true,
        deletionScheduledAt: pending.deletionScheduledAt,
        deletionRequestedByName: pending.deletionRequestedByName,
        deletionRequestedAt: pending.deletionRequestedAt,
      };
    }

    const [history, notifications] = await Promise.all([
      studentRepository.shortlistHistory(studentId, instituteId),
      shortlistRepository.countForStudent(studentId, instituteId),
    ]);
    return {
      profile,
      completion: calculateCompletion(profile),
      shortlistHistory: history,
      notificationCount: notifications,
      pendingDeletion: false,
      deletionScheduledAt: null,
      deletionRequestedByName: null,
      deletionRequestedAt: null,
    };
  },

  async listRequests(instituteId: string, filters: { status: RequestStatus | null; q: string }) {
    return requestRepository.listForInstitute(instituteId, { ...filters, q: filters.q.trim().toLowerCase() });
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

  async listDispatches(instituteId: string) {
    return shortlistRepository.listDispatches(instituteId);
  },
};
