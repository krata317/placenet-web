import type {
  EducationLevel,
  NotificationPage,
  ProfileCompletion,
  ScoreType,
  StudentDashboard,
  StudentProfile,
} from '@placenet/shared';
import { studentRepository } from '../repositories/student.repository';
import { skillRepository } from '../repositories/skill.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { accountRepository } from '../repositories/account.repository';
import { courseService } from './course.service';
import { shortlistRepository } from '../repositories/shortlist.repository';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { invalidateUser } from '../lib/userCache';

type EducationPayload = Record<string, unknown>;

const scoreForInstitute = (
  institute: { scoreType: ScoreType; scoreScale: number | null },
  value: number,
  label: string,
): { scoreType: ScoreType; scoreValue: number; scoreScale: number | null } => {
  if (institute.scoreType === 'PERCENTAGE') {
    if (value > 100) throw badRequest(`${label} cannot be more than 100%`);
    return { scoreType: 'PERCENTAGE', scoreValue: value, scoreScale: null };
  }
  if (!institute.scoreScale) {
    throw badRequest('Your institute has not set a CGPA scale yet. Ask your placement cell to finish setting it up.');
  }
  if (value > institute.scoreScale) {
    throw badRequest(`${label} cannot be more than ${institute.scoreScale} on your institute's CGPA scale`);
  }
  return { scoreType: 'CGPA', scoreValue: value, scoreScale: institute.scoreScale };
};

const educationProps = (
  level: EducationLevel,
  payload: EducationPayload,
  course: { id: string; name: string } | null,
  institute: { scoreType: ScoreType; scoreScale: number | null },
): Record<string, unknown> => {
  if (level === 'CLASS_10') {
    return {
      board: payload.board,
      stream: null,
      courseId: null,
      courseName: null,
      passingYear: payload.passingYear,
      scoreType: 'PERCENTAGE',
      scoreValue: payload.scoreValue,
      scoreScale: null,
      activeBacklogs: null,
    };
  }
  if (level === 'CLASS_12') {
    return {
      board: payload.board,
      stream: payload.stream,
      courseId: null,
      courseName: null,
      passingYear: payload.passingYear,
      scoreType: 'PERCENTAGE',
      scoreValue: payload.scoreValue,
      scoreScale: null,
      activeBacklogs: null,
    };
  }
  const label = level === 'MINOR' ? 'Your minor score' : 'Your course score';
  return {
    board: null,
    stream: null,
    courseId: course?.id ?? null,
    courseName: course?.name ?? null,
    passingYear: payload.passingYear,
    ...scoreForInstitute(institute, Number(payload.scoreValue), label),
    activeBacklogs: payload.activeBacklogs,
  };
};

const experienceProps = (payload: Record<string, unknown>): Record<string, unknown> => ({
  organization: payload.organization,
  jobTitle: payload.jobTitle,
  startDate: payload.startDate,
  endDate: payload.isCurrent ? null : payload.endDate,
  isCurrent: payload.isCurrent,
  description: payload.description,
});

export const calculateCompletion = (profile: StudentProfile): ProfileCompletion => {
  const has = (value: unknown): boolean => value !== null && value !== undefined && value !== '';
  const levels = new Set(profile.education.map((item) => item.level));

  const checks: { label: string; done: boolean }[] = [
    { label: 'Full name', done: has(profile.fullName) },
    { label: 'Date of birth', done: has(profile.dateOfBirth) },
    { label: 'Phone number', done: has(profile.phone) },
    { label: 'City', done: has(profile.city) },
    { label: 'State', done: has(profile.state) },
    { label: 'LinkedIn profile', done: has(profile.linkedin) },
    { label: 'GitHub profile', done: has(profile.github) },
    { label: 'Portfolio or website', done: has(profile.portfolio) },
    { label: 'Resume link', done: has(profile.resumeUrl) },
    { label: 'Class 10 details', done: levels.has('CLASS_10') },
    { label: 'Class 12 details', done: levels.has('CLASS_12') },
    { label: 'Course details', done: levels.has('ONGOING') },
    { label: 'At least one skill', done: profile.skills.length > 0 },
  ];

  const completed = checks.filter((check) => check.done).length;
  const total = checks.length;

  return {
    percent: Math.round((completed / total) * 100),
    completed,
    total,
    missing: checks.filter((check) => !check.done).map((check) => check.label),
  };
};

export const studentService = {
  async getProfile(studentId: string, instituteId: string): Promise<StudentProfile> {
    const profile = await studentRepository.getProfile(studentId, instituteId);
    if (!profile) throw notFound("We couldn't find that profile.");
    return profile;
  },

  async updateProfile(
    studentId: string,
    instituteId: string,
    payload: {
      fullName: string;
      dateOfBirth: string | null;
      gender: string;
      phone: string | null;
      city: string | null;
      state: string | null;
      linkedin: string | null;
      github: string | null;
      portfolio: string | null;
      resumeUrl: string;
    },
  ): Promise<StudentProfile> {
    const existing = await studentRepository.getProfile(studentId, instituteId);
    if (!existing) throw notFound("We couldn't find that profile.");

    // Only the fixed profile fields are writable. Role and institute are never
    // part of this payload, so a student cannot move themselves to another
    // tenant through a profile update.
    await studentRepository.updateProfile(studentId, instituteId, {
      fullName: payload.fullName,
      dateOfBirth: payload.dateOfBirth,
      gender: payload.gender,
      phone: payload.phone,
      city: payload.city,
      state: payload.state,
      linkedin: payload.linkedin,
      github: payload.github,
      portfolio: payload.portfolio,
      resumeUrl: payload.resumeUrl,
    });

    return this.getProfile(studentId, instituteId);
  },

  /**
   * One academic record. The course's score type and scale always come from the
   * institute, never from the request, so two students of the same institute can
   * never report incompatible scores.
   */
  async upsertEducation(studentId: string, instituteId: string, level: EducationLevel, payload: EducationPayload): Promise<StudentProfile> {
    const institute = await instituteRepository.findById(instituteId);
    if (!institute) throw notFound("We couldn't find your institute.");

    let course: { id: string; name: string } | null = null;
    if (level === 'ONGOING' || level === 'MINOR') {
      const existing = await studentRepository.getProfile(studentId, instituteId);
      if (!existing) throw notFound("We couldn't find that profile.");
      const current = existing.education.find((record) => record.level === level)?.courseId ?? null;
      const resolved = await courseService.resolveForProfile(instituteId, String(payload.courseId), current);
      course = { id: resolved.id, name: resolved.name };
    }

    await studentRepository.upsertEducation(studentId, instituteId, level, educationProps(level, payload, course, institute));
    return this.getProfile(studentId, instituteId);
  },

  /** The one-time setup: identity, courses and the academic record. */
  async completeSetup(
    studentId: string,
    instituteId: string,
    input: {
      gender: string;
      resumeUrl: string;
      courseId: string;
      minorCourseId: string | null;
      class10: Record<string, unknown>;
      class12: Record<string, unknown>;
      course: { passingYear: number; scoreValue: number; activeBacklogs: number };
      minor: { passingYear: number; scoreValue: number; activeBacklogs: number } | null;
    },
  ): Promise<StudentProfile> {
    const account = await accountRepository.findById('STUDENT', studentId);
    if (!account || account.instituteId !== instituteId) throw forbidden('This account does not belong to that institute.');
    if (account.onboardingCompletedAt) throw conflict('Your profile is already set up.');

    await studentRepository.updateProfile(studentId, instituteId, {
      gender: input.gender,
      resumeUrl: input.resumeUrl,
    });

    await this.upsertEducation(studentId, instituteId, 'CLASS_10', input.class10);
    await this.upsertEducation(studentId, instituteId, 'CLASS_12', input.class12);
    await this.upsertEducation(studentId, instituteId, 'ONGOING', { courseId: input.courseId, ...input.course });

    if (input.minorCourseId && input.minor) {
      await this.upsertEducation(studentId, instituteId, 'MINOR', { courseId: input.minorCourseId, ...input.minor });
    } else {
      // Setup is the one moment a minor can disappear; later edits use the
      // dedicated delete endpoint.
      await studentRepository.deleteEducation(studentId, instituteId, 'MINOR');
    }

    const completed = await studentRepository.markOnboardingComplete(studentId, instituteId);
    if (!completed) throw notFound("We couldn't find that profile.");
    // The session reloads the account on every request from this cache.
    invalidateUser('STUDENT', studentId);
    return this.getProfile(studentId, instituteId);
  },

  async deleteEducation(studentId: string, instituteId: string, level: EducationLevel): Promise<StudentProfile> {
    const removed = await studentRepository.deleteEducation(studentId, instituteId, level);
    if (!removed) throw notFound("We couldn't find that record.");
    return this.getProfile(studentId, instituteId);
  },

  async addExperience(studentId: string, instituteId: string, payload: Record<string, unknown>): Promise<StudentProfile> {
    await studentRepository.addExperience(studentId, instituteId, experienceProps(payload));
    return this.getProfile(studentId, instituteId);
  },

  async updateExperience(
    studentId: string,
    instituteId: string,
    experienceId: string,
    payload: Record<string, unknown>,
  ): Promise<StudentProfile> {
    const updated = await studentRepository.updateExperience(studentId, instituteId, experienceId, experienceProps(payload));
    if (!updated) throw notFound("We couldn't find that experience.");
    return this.getProfile(studentId, instituteId);
  },

  async deleteExperience(studentId: string, instituteId: string, experienceId: string): Promise<StudentProfile> {
    const removed = await studentRepository.deleteExperience(studentId, instituteId, experienceId);
    if (!removed) throw notFound("We couldn't find that experience.");
    return this.getProfile(studentId, instituteId);
  },

  async setSkills(studentId: string, instituteId: string, skillIds: string[]): Promise<StudentProfile> {
    const unique = [...new Set(skillIds)];
    if (unique.length > 0) {
      const skills = await skillRepository.findManyByIds(unique, instituteId);
      if (skills.length !== unique.length) {
        throw badRequest('Some of those skills are no longer available.');
      }
      // A skill the institute has since deactivated may stay on a profile that
      // already had it, so a student is never trapped by a checkbox that is no
      // longer shown. Adding a deactivated skill that was not already selected
      // is still refused.
      const existing = await studentRepository.getProfile(studentId, instituteId);
      const alreadyLinked = new Set((existing?.skills ?? []).map((skill) => skill.id));
      const newlyAddedInactive = skills.filter((skill) => !skill.active && !alreadyLinked.has(skill.id));
      if (newlyAddedInactive.length > 0) {
        throw badRequest(
          `These skills are no longer offered: ${newlyAddedInactive.map((skill) => skill.name).join(', ')}`,
        );
      }
    }
    await studentRepository.setSkills(studentId, instituteId, unique);
    return this.getProfile(studentId, instituteId);
  },

  async dashboard(studentId: string, instituteId: string): Promise<StudentDashboard> {
    const profile = await this.getProfile(studentId, instituteId);
    const [unreadNotifications, recentNotifications, totalNotifications] = await Promise.all([
      shortlistRepository.countUnread(studentId, instituteId),
      shortlistRepository.recentForStudent(studentId, instituteId, 4),
      shortlistRepository.countForStudent(studentId, instituteId),
    ]);

    return {
      profile,
      completion: calculateCompletion(profile),
      unreadNotifications,
      recentNotifications,
      totalNotifications,
    };
  },

  async listNotifications(
    studentId: string,
    instituteId: string,
    page: number,
    pageSize: number,
    unreadOnly = false,
  ): Promise<NotificationPage> {
    const [items, total, unread] = await Promise.all([
      shortlistRepository.listForStudent(studentId, instituteId, page, pageSize, unreadOnly),
      shortlistRepository.countForStudent(studentId, instituteId, unreadOnly),
      shortlistRepository.countUnread(studentId, instituteId),
    ]);
    return { items, total, page, pageSize, unread };
  },

  async markNotificationRead(studentId: string, instituteId: string, notificationId: string): Promise<void> {
    const updated = await shortlistRepository.markRead(studentId, instituteId, notificationId);
    if (!updated) throw notFound("We couldn't find that notification.");
  },
};
