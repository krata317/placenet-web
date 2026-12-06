import type { AuthUser, DeletionScheduleResult, Role } from '@placenet/shared';
import { DELETION_GRACE_DAYS } from '@placenet/shared';
import { accountRepository } from '../repositories/account.repository';
import { deletionRepository } from '../repositories/deletion.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { sessionRepository } from '../repositories/session.repository';
import { studentRepository } from '../repositories/student.repository';
import { verifyPassword } from '../lib/password';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { isConstraintError } from '../db/pool';
import { msFromNow } from '../lib/tokens';
import { invalidateUser } from '../lib/userCache';
import { emailService } from './email.service';
import { logger } from '../lib/logger';

const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'student',
  RECRUITER: 'recruiter',
  INSTITUTE_ADMIN: 'institute administrator',
  PLACENET_ADMIN: 'platform administrator',
};

const GRACE_MS = DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

/** A readable date for the "will be deleted on" sentence. */
const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso),
  );

/** Email failures never block a deletion; they are logged instead. */
async function send(label: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.warn(`Email failed (${label})`, { reason: error instanceof Error ? error.message : String(error) });
  }
}

export const accountDeletionService = {
  /**
   * Schedules the signed-in account for deletion.
   *
   * The password proves it is really them. The account is hidden and signed out
   * immediately, but the data stays intact for the grace period so the owner
   * can cancel by signing in again.
   */
  async scheduleOwnDeletion(user: AuthUser, password: string): Promise<DeletionScheduleResult> {
    if (user.role === 'PLACENET_ADMIN') {
      throw forbidden('The platform administrator account cannot be deleted.');
    }
    if (user.role === 'STUDENT') {
      throw forbidden('Student accounts are managed by the placement cell. Ask them to remove your account.');
    }

    const account = await accountRepository.findById(user.role, user.id);
    if (!account) throw notFound('This account no longer exists.');
    if (account.deletionScheduledAt) {
      return { deletionScheduledAt: account.deletionScheduledAt };
    }

    const valid = await verifyPassword(password, account.passwordHash);
    if (!valid) {
      throw badRequest('That password is not correct, so nothing was changed.');
    }

    const scheduledAt = msFromNow(GRACE_MS);
    const scheduled =
      account.kind === 'RECRUITER'
        ? await deletionRepository.scheduleRecruiter(account.id, scheduledAt)
        : await deletionRepository.scheduleInstitute(account.instituteId ?? '', scheduledAt, account.id);

    if (!scheduled) throw notFound('This account no longer exists.');

    // Signed out everywhere, immediately.
    await sessionRepository.destroyForUser(account.id);
    invalidateUser(account.kind, account.id);

    await send('deletion-scheduled', () =>
      emailService.sendDeletionScheduled({
        to: account.email,
        roleLabel: ROLE_LABEL[account.kind],
        deletionDate: formatDate(scheduledAt),
      }),
    );

    return { deletionScheduledAt: scheduledAt };
  },

  /** Cancels a scheduled deletion. Access is restored before this returns. */
  async cancelOwnDeletion(user: AuthUser): Promise<void> {
    if (user.role === 'STUDENT') {
      throw forbidden('Student accounts are managed by the placement cell. Ask them to restore your account.');
    }

    let restored: boolean;
    try {
      if (user.role === 'RECRUITER') {
        restored = await deletionRepository.restoreRecruiter(user.id);
      } else {
        // The institute is hidden while scheduled, so its id comes from the
        // administrator's own record rather than the joined institute.
        const account = await accountRepository.findById('INSTITUTE_ADMIN', user.id);
        const instituteId = account?.instituteId ?? user.institute?.id;
        if (!instituteId) throw notFound('This account is not scheduled for deletion.');
        restored = await deletionRepository.restoreInstitute(instituteId);
      }
    } catch (error) {
      if (isConstraintError(error)) {
        throw conflict('A registration number was taken while this account was scheduled. Contact support.');
      }
      throw error;
    }

    if (!restored) throw notFound('This account is not scheduled for deletion.');

    // The cached copy still says "scheduled"; drop it so the next request sees
    // the restored account.
    invalidateUser(user.role, user.id);
  },

  /**
   * The institute removes one student. The student is hidden and signed out at
   * once, and told the date; the institute can restore them until then.
   */
  async removeStudent(admin: AuthUser, studentId: string, password: string): Promise<DeletionScheduleResult> {
    if (!admin.institute) throw forbidden('This account is not linked to an institute.');

    const account = await accountRepository.findById('INSTITUTE_ADMIN', admin.id);
    if (!account) throw notFound('This account no longer exists.');

    const valid = await verifyPassword(password, account.passwordHash);
    if (!valid) {
      throw badRequest('That password is not correct, so nothing was changed.');
    }

    const student = await studentRepository.getProfile(studentId, admin.institute.id);
    if (!student) throw notFound("We couldn't find that student.");

    const scheduledAt = msFromNow(GRACE_MS);
    const scheduled = await deletionRepository.scheduleStudent({
      studentId,
      instituteId: admin.institute.id,
      scheduledAt,
      source: 'INSTITUTE',
      requestedBy: admin.id,
    });
    if (!scheduled) throw notFound("We couldn't find that student.");

    await sessionRepository.destroyForUser(studentId);
    invalidateUser('STUDENT', studentId);

    await send('student-removal-scheduled', () =>
      emailService.sendStudentRemovalScheduled({
        to: student.email,
        studentName: student.fullName,
        instituteName: admin.institute?.name ?? 'your institute',
        deletionDate: formatDate(scheduledAt),
      }),
    );

    return { deletionScheduledAt: scheduledAt };
  },

  /** Puts a scheduled student back, immediately. */
  async restoreStudent(admin: AuthUser, studentId: string): Promise<void> {
    if (!admin.institute) throw forbidden('This account is not linked to an institute.');
    let restored: boolean;
    try {
      restored = await deletionRepository.restoreStudent(studentId, admin.institute.id);
    } catch (error) {
      if (isConstraintError(error)) {
        throw conflict('That registration number is now used by another student.');
      }
      throw error;
    }
    if (!restored) throw notFound('This student is not scheduled for deletion.');
    invalidateUser('STUDENT', studentId);
  },

  /**
   * Runs after the grace period. Emails are attempted first but never block the
   * deletion, which is the one place where "tell them" is less important than
   * "do it".
   */
  async finaliseDue(now: string): Promise<number> {
    const due = await deletionRepository.findDue(now);
    let finalised = 0;

    for (const row of due) {
      if (row.kind === 'INSTITUTE_ADMIN') continue; // removed with the institute
      // A student suspended because the whole institute is closing is finalised
      // with that institute, in one step.
      if (row.kind === 'STUDENT' && row.source === 'INSTITUTE_CLOSED') continue;

      if (row.kind === 'STUDENT' && row.instituteId) {
        const institute = await instituteRepository.findById(row.instituteId);
        await send('goodbye-student', () =>
          emailService.sendAccountDeleted({
            to: row.email ?? '',
            roleLabel: 'student',
            email: row.email ?? '',
            removedStudents: 0,
          }),
        );
        const admin = await accountRepository.findAdminForInstitute(row.instituteId as string);
        if (admin) {
          await send('student-removal-confirmed', () =>
            emailService.sendStudentRemovalConfirmed({
              to: admin.email,
              studentName: row.fullName ?? 'A student',
              instituteName: institute?.name ?? 'your institute',
            }),
          );
        }
        if (await deletionRepository.finaliseStudent(row.id, row.instituteId)) finalised += 1;
        continue;
      }

      if (row.kind === 'RECRUITER') {
        await send('goodbye-recruiter', () =>
          emailService.sendAccountDeleted({
            to: row.email ?? '',
            roleLabel: 'recruiter',
            email: row.email ?? '',
            removedStudents: 0,
          }),
        );
        if (await deletionRepository.finaliseRecruiter(row.id)) finalised += 1;
        continue;
      }

      if (row.kind === 'INSTITUTE') {
        const removedStudents = await studentRepository.count(row.id, { q: '', includePending: true });
        const admins = await deletionRepository.listPendingAdmins(row.id);
        for (const admin of admins) {
          await send('goodbye-institute', () =>
            emailService.sendAccountDeleted({
              to: admin.email,
              roleLabel: 'institute administrator',
              email: admin.email,
              removedStudents,
            }),
          );
        }
        if (await deletionRepository.finaliseInstitute(row.id)) finalised += 1;
      }
    }

    return finalised;
  },
};
