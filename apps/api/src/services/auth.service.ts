import type { AuthUser, OnboardingSubmitResult, PasswordResetContext, Role } from '@placenet/shared';
import { ONBOARDING_WINDOW_DAYS, rollNumberKey } from '@placenet/shared';
import { accountRepository, type AccountRow } from '../repositories/account.repository';
import { deletionRepository } from '../repositories/deletion.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { banRepository } from '../repositories/ban.repository';
import { onboardingRepository } from '../repositories/onboarding.repository';
import { passwordResetRepository } from '../repositories/registration.repository';
import { sessionRepository } from '../repositories/session.repository';
import { hashPassword, verifyPassword } from '../lib/password';
import { badRequest, conflict, forbidden, gone, unauthorized } from '../lib/errors';
import { generateToken, hashToken, isExpired, msFromNow, verifyStudentCode } from '../lib/tokens';
import { getCachedUser, setCachedUser } from '../lib/userCache';
import { env } from '../config/env';
import { emailService } from './email.service';
import { logger } from '../lib/logger';

// A syntactically valid bcrypt hash used to equalise response time when no account matches.
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'student',
  RECRUITER: 'recruiter',
  INSTITUTE_ADMIN: 'institute administrator',
};

const TAB_LABEL: Record<Role, string> = {
  STUDENT: 'Student',
  RECRUITER: 'Recruiter',
  INSTITUTE_ADMIN: 'Institute',
};

const toAuthUser = (account: AccountRow): AuthUser => ({
  id: account.id,
  role: account.kind,
  email: account.email,
  displayName: account.displayName,
  emailNotifications: account.emailNotifications,
  deletionScheduledAt: account.deletionScheduledAt,
  deletionSource: account.deletionSource,
  ...(account.username ? { username: account.username } : {}),
  institute:
    account.instituteId && account.instituteName
      ? {
          id: account.instituteId,
          name: account.instituteName,
          aisheCode: account.instituteAisheCode ?? '',
          state: account.instituteState ?? '',
          district: account.instituteDistrict ?? '',
        }
      : null,
});

const looksLikeEmail = (value: string): boolean => value.includes('@');

export const authService = {
  /**
   * Student sign-up. No account is created here: the institute and its shared
   * code are checked, then a request is filed for an administrator to approve.
   * The chosen password is stored as a hash on the request so approval can
   * create the account without asking the student again.
   */
  async submitOnboarding(input: {
    fullName: string;
    rollNumber: string;
    email: string;
    password: string;
    gender: string;
    resumeUrl: string;
    instituteId: string;
    studentCode: string;
  }): Promise<OnboardingSubmitResult> {
    const institute = await instituteRepository.findById(input.instituteId);
    if (!institute || !institute.active) {
      throw badRequest('Choose a registered institute from the list.');
    }

    if (!verifyStudentCode(institute.id, input.studentCode, institute.studentCodeHash)) {
      throw badRequest(
        'That student code does not match this institute. Ask your placement cell for the current code.',
      );
    }

    const email = input.email.trim().toLowerCase();
    if (await banRepository.isBanned(institute.id, email)) {
      throw forbidden(
        'This email address cannot be used to join this institute. Contact your placement cell if you think that is a mistake.',
      );
    }

    if (await accountRepository.emailExists(email)) {
      throw conflict('An account with this email address already exists. Try signing in instead.');
    }

    if (await onboardingRepository.pendingExists(institute.id, email)) {
      throw conflict('A request from this email address is already waiting for your institute.');
    }

    const key = rollNumberKey(input.rollNumber);
    if (await onboardingRepository.rollNumberTaken(institute.id, key)) {
      throw conflict('That registration number is already in use at this institute.');
    }

    const expiresAt = msFromNow(ONBOARDING_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const created = await onboardingRepository.createPending({
      instituteId: institute.id,
      fullName: input.fullName,
      email,
      emailKey: email,
      rollNumber: input.rollNumber.trim(),
      rollNumberKey: key,
      passwordHash: await hashPassword(input.password),
      gender: input.gender,
      resumeUrl: input.resumeUrl,
      expiresAt,
    });

    if (!created) {
      throw conflict('A request from this email address is already waiting for your institute.');
    }

    await emailService
      .sendOnboardingReceived({
        to: email,
        studentName: input.fullName,
        instituteName: institute.name,
      })
      .catch((error: unknown) =>
        logger.warn('Onboarding receipt email failed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );

    return { status: 'PENDING', requestId: created.id, expiresAt: created.expiresAt };
  },

  /** Sign in with an email address or a username. */
  async login(input: { identifier: string; password: string; role?: Role }): Promise<AuthUser> {
    const identifier = input.identifier.trim();
    const accounts = looksLikeEmail(identifier)
      ? await accountRepository.findByEmail(identifier.toLowerCase())
      : await accountRepository.findByUsername(identifier.toLowerCase());

    const candidates = input.role ? accounts.filter((account) => account.kind === input.role) : accounts;

    if (candidates.length === 0) {
      // The password may still be right for an account of another type. Only
      // after it checks out do we say which tab to use, so an attacker who does
      // not know the password learns nothing about the address.
      const matches = [];
      for (const account of accounts) {
        if (await verifyPassword(input.password, account.passwordHash)) matches.push(account);
      }
      if (matches.length > 0) {
        const kind = (matches[0] as AccountRow).kind;
        throw conflict(`This is a ${ROLE_LABEL[kind]} account. Use the ${TAB_LABEL[kind]} tab to sign in.`);
      }
      await verifyPassword(input.password, DUMMY_HASH);
      throw unauthorized('Email/username or password is incorrect');
    }

    if (candidates.length > 1) {
      throw conflict('This sign-in detail is used by more than one account type. Choose the account type you want.');
    }

    const account = candidates[0] as AccountRow;
    const valid = await verifyPassword(input.password, account.passwordHash);
    if (!valid) {
      throw unauthorized('Email/username or password is incorrect');
    }

    // An institute administrator without a live institute cannot be authorised safely.
    // A scheduled deletion is the one exception: the account must be able to sign
    // in to reach the cancellation screen.
    if (account.kind === 'INSTITUTE_ADMIN' && !account.instituteId && !account.deletionScheduledAt) {
      throw forbidden('This administrator account is not linked to an institute. Ask for help from your placement cell.');
    }

    return toAuthUser(account);
  },

  async loadUser(role: Role, id: string): Promise<AuthUser | null> {
    const cached = getCachedUser(role, id);
    if (cached !== undefined) return cached;

    const account = await accountRepository.findById(role, id);
    let user: AuthUser | null = null;
    if (account && !(account.kind === 'INSTITUTE_ADMIN' && !account.instituteId && !account.deletionScheduledAt)) {
      user = toAuthUser(account);
    }

    setCachedUser(role, id, user);
    return user;
  },

  /**
   * Always resolves successfully so the endpoint cannot be used to discover
   * which addresses have accounts.
   */
  async requestPasswordReset(email: string, role: Role): Promise<void> {
    const accounts = await accountRepository.findByEmail(email);
    // Only the account of the chosen type can be reset, so a shared email
    // address never lets one account type change another's password.
    const account = accounts.find((candidate) => candidate.kind === role);
    if (!account) {
      logger.info('Password reset requested for an unknown address (no email sent)');
      return;
    }
    if (!emailService.isConfigured()) {
      logger.warn('Password reset requested but email delivery is not configured');
      return;
    }

    const token = generateToken();
    await passwordResetRepository.create({
      tokenHash: hashToken(token),
      accountKind: account.kind,
      accountId: account.id,
      email: account.email,
      expiresAt: msFromNow(env.passwordResetTtlMs),
    });

    try {
      await emailService.sendPasswordReset(account.email, `${env.appBaseUrl}/reset-password?token=${token}`);
    } catch (error) {
      logger.warn('Password reset email failed', { reason: error instanceof Error ? error.message : String(error) });
    }
  },

  async completePasswordReset(token: string, password: string): Promise<void> {
    const record = await passwordResetRepository.consume(hashToken(token), new Date().toISOString());
    if (!record || isExpired(record.expiresAt)) {
      throw gone('This password reset link is invalid or has expired. Request a new one.');
    }

    const kind = record.accountKind as Role;
    const passwordHash = await hashPassword(password);
    const updated = await accountRepository.setPassword(kind, record.accountId, passwordHash);
    if (!updated) throw gone('This account no longer exists.');

    // A reset means the old password may be compromised: sign out every device
    // that is still holding a session for this account.
    await sessionRepository.destroyForUser(record.accountId);
  },

  /**
   * Looks at what a reset link points at without spending it. A scheduled
   * account is sent to the restore screen first; the token stays valid so the
   * reset can continue afterwards.
   */
  async getResetContext(token: string): Promise<PasswordResetContext> {
    const record = await passwordResetRepository.findByTokenHash(hashToken(token));
    if (!record || record.usedAt || isExpired(record.expiresAt)) {
      return { state: 'INVALID', deletionScheduledAt: null, role: null };
    }

    const kind = record.accountKind as Role;
    const account = await accountRepository.findById(kind, record.accountId);
    if (!account) return { state: 'INVALID', deletionScheduledAt: null, role: null };

    return {
      state: account.deletionScheduledAt ? 'SCHEDULED' : 'OK',
      deletionScheduledAt: account.deletionScheduledAt,
      role: kind,
    };
  },

  /**
   * Restores a scheduled account from its reset link. Holding the link proves
   * control of the mailbox, which is the same proof a reset relies on. Students
   * are restored by their placement team, never themselves.
   */
  async restoreWithResetToken(token: string): Promise<void> {
    const record = await passwordResetRepository.findByTokenHash(hashToken(token));
    if (!record || record.usedAt || isExpired(record.expiresAt)) {
      throw gone('This password reset link is invalid or has expired. Request a new one.');
    }

    const kind = record.accountKind as Role;
    const account = await accountRepository.findById(kind, record.accountId);
    if (!account) throw gone('This account no longer exists.');
    if (!account.deletionScheduledAt) return; // already active

    if (kind === 'STUDENT') {
      throw forbidden('Your placement team manages student accounts. Ask them to restore it.');
    }

    const restored =
      kind === 'RECRUITER'
        ? await deletionRepository.restoreRecruiter(account.id)
        : await deletionRepository.restoreInstitute(account.instituteId ?? '');

    if (!restored) throw gone('This account is no longer scheduled for deletion.');
  },
};
