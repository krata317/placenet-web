import type { AuthUser, LoginResult, OnboardingSubmitResult, PasswordResetContext, Role } from '@placenet/shared';
import { ONBOARDING_WINDOW_DAYS, rollNumberKey } from '@placenet/shared';
import { accountRepository, type AccountRow } from '../repositories/account.repository';
import { deletionRepository } from '../repositories/deletion.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { banRepository } from '../repositories/ban.repository';
import { onboardingRepository } from '../repositories/onboarding.repository';
import { passwordResetRepository } from '../repositories/registration.repository';
import { registrationRequestRepository } from '../repositories/registrationRequest.repository';
import { sessionRepository } from '../repositories/session.repository';
import { loginChallengeRepository } from '../repositories/loginChallenge.repository';
import { hashPassword, verifyPassword } from '../lib/password';
import { badRequest, conflict, emailUnavailable, forbidden, gone, tooManyRequests, unauthorized } from '../lib/errors';
import { generateOtp, generateToken, hashOtp, hashToken, isExpired, msFromNow, verifyOtpHash } from '../lib/tokens';
import { newId } from '../lib/ids';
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
  PLACENET_ADMIN: 'platform administrator',
};

const TAB_LABEL: Record<Role, string> = {
  STUDENT: 'Student',
  RECRUITER: 'Recruiter',
  INSTITUTE_ADMIN: 'Institute',
  PLACENET_ADMIN: 'Admin',
};

const toAuthUser = (account: AccountRow): AuthUser => ({
  id: account.id,
  role: account.kind,
  email: account.email,
  displayName: account.displayName,
  // Approval creates the account; the setup that follows is what makes it usable.
  needsSetup: account.onboardingCompletedAt === null,
  emailNotifications: account.emailNotifications,
  twoFactorEnabled: account.twoFactorEnabled,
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
          scoreType: account.instituteScoreType === 'CGPA' ? 'CGPA' : 'PERCENTAGE',
          scoreScale: account.instituteScoreScale ?? null,
        }
      : null,
});

const looksLikeEmail = (value: string): boolean => value.includes('@');

/**
 * Only these accounts can require a code. Students sign in with a password only,
 * and the platform administrator opts in from its own settings page.
 */
const TWO_FACTOR_ROLES: Role[] = ['RECRUITER', 'INSTITUTE_ADMIN', 'PLACENET_ADMIN'];

export const authService = {
  /**
   * Student join request. No account is created here: the institute reviews the
   * request first. Gender, resume and academics are collected in the one-time
   * setup after approval, so they are not part of this payload.
   */
  async submitOnboarding(input: {
    fullName: string;
    rollNumber: string;
    email: string;
    password: string;
    instituteId: string;
  }): Promise<OnboardingSubmitResult> {
    const institute = await instituteRepository.findById(input.instituteId);
    if (!institute || !institute.active) {
      throw badRequest('Choose a registered institute from the list.');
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

  /**
   * Sign in with an email address or a username. A correct password is either
   * enough (returns the user) or the start of a second step (returns a
   * challenge); the session is only created by the caller that gets a user.
   */
  async login(input: { identifier: string; password: string; role?: Role }): Promise<LoginResult> {
    const identifier = input.identifier.trim();
    const accounts = looksLikeEmail(identifier)
      ? await accountRepository.findByEmail(identifier.toLowerCase())
      : await accountRepository.findByUsername(identifier.toLowerCase());

    const candidates = input.role ? accounts.filter((account) => account.kind === input.role) : accounts;

    if (candidates.length === 0) {
      // An institute or recruiter may have a request that was never turned into
      // an account. Only explain its fate once the password proves ownership.
      const kind =
        input.role === 'INSTITUTE_ADMIN' ? 'INSTITUTE' : input.role === 'RECRUITER' ? 'RECRUITER' : null;
      if (kind && looksLikeEmail(identifier)) {
        const request = await registrationRequestRepository.findForLogin(identifier.toLowerCase(), kind);
        if (request && (await verifyPassword(input.password, request.passwordHash))) {
          if (request.status === 'PENDING') {
            throw conflict('Your registration request is still waiting for the Placenet team to review it.');
          }
          if (request.status === 'REJECTED') {
            throw forbidden(
              'Your registration request was not approved. Check the email we sent you, or register again with more detail.',
            );
          }
        }
      }

      // The password may still be right for an account of another type. Only
      // after it checks out do we say which tab to use, so an attacker who does
      // not know the password learns nothing about the address.
      const matches = [];
      for (const account of accounts) {
        if (await verifyPassword(input.password, account.passwordHash)) matches.push(account);
      }
      if (matches.length > 0) {
        const kindOfMatch = (matches[0] as AccountRow).kind;
        if (kindOfMatch === 'PLACENET_ADMIN') {
          throw conflict('This is the platform administrator account. Sign in from the admin sign-in page.');
        }
        throw conflict(`This is a ${ROLE_LABEL[kindOfMatch]} account. Use the ${TAB_LABEL[kindOfMatch]} tab to sign in.`);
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

    if (account.twoFactorEnabled && TWO_FACTOR_ROLES.includes(account.kind)) {
      return this.startLoginChallenge(account);
    }

    return { status: 'OK', user: toAuthUser(account) };
  },

  /**
   * Emails a six-digit code and returns the challenge. Failing closed is
   * deliberate: an account that asked for a second factor must not be let in
   * without it just because the mail transport is down.
   */
  async startLoginChallenge(account: AccountRow): Promise<LoginResult> {
    if (!emailService.isConfigured()) {
      throw emailUnavailable(
        'Two-factor authentication is on for this account, but this server cannot send email right now. Ask the platform administrator to check the mail settings.',
      );
    }

    // A new sign-in replaces anything still pending for this account.
    await loginChallengeRepository.deleteForAccount(account.id);

    const id = newId('lch');
    const otp = generateOtp();
    const expiresAt = msFromNow(env.otpTtlMs);
    await loginChallengeRepository.create({
      id,
      accountId: account.id,
      otpHash: hashOtp(id, otp),
      expiresAt,
    });

    // A failure here must not leave a challenge that nobody can answer.
    try {
      await emailService.sendOtp(account.email, 'sign-in', otp);
    } catch (error) {
      await loginChallengeRepository.deleteForAccount(account.id);
      logger.warn('Two-factor code could not be sent', {
        reason: error instanceof Error ? error.message : String(error),
      });
      throw emailUnavailable('We could not send the sign-in code. Try again in a moment.');
    }

    return { status: 'OTP_REQUIRED', challengeId: id, email: account.email, expiresAt };
  },

  /** The second step: the emailed code turns the challenge into a user. */
  async verifyLoginOtp(challengeId: string, code: string): Promise<AuthUser> {
    const challenge = await loginChallengeRepository.findById(challengeId);
    if (!challenge || challenge.consumedAt) {
      throw unauthorized('This sign-in has expired. Enter your password again.');
    }
    if (isExpired(challenge.expiresAt)) {
      throw gone('That code has expired. Enter your password again to get a new one.');
    }
    if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) {
      throw tooManyRequests('Too many incorrect codes. Enter your password again.');
    }

    if (!verifyOtpHash(challenge.id, code, challenge.otpHash)) {
      const attempts = await loginChallengeRepository.recordFailedAttempt(challenge.id);
      const remaining = Math.max(0, env.OTP_MAX_ATTEMPTS - attempts);
      throw badRequest(
        remaining > 0
          ? `That code is not correct. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'That code is not correct. Enter your password again to get a new one.',
      );
    }

    // Consuming first means two parallel submissions cannot both open a session.
    const spent = await loginChallengeRepository.consume(challenge.id);
    if (!spent) throw unauthorized('This sign-in has expired. Enter your password again.');

    const account = await accountRepository.findById(challenge.role, challenge.accountId);
    if (!account) throw unauthorized('Email/username or password is incorrect');
    if (account.kind === 'INSTITUTE_ADMIN' && !account.instituteId && !account.deletionScheduledAt) {
      throw forbidden('This administrator account is not linked to an institute. Ask for help from your placement cell.');
    }

    return toAuthUser(account);
  },

  /** Sends a fresh code for a challenge that is still open. */
  async resendLoginOtp(challengeId: string): Promise<void> {
    const challenge = await loginChallengeRepository.findById(challengeId);
    if (!challenge || challenge.consumedAt) {
      throw unauthorized('This sign-in has expired. Enter your password again.');
    }
    if (isExpired(challenge.expiresAt)) {
      throw gone('This sign-in has expired. Enter your password again.');
    }
    if (challenge.resends >= env.OTP_MAX_RESENDS) {
      throw tooManyRequests('You have requested too many codes. Enter your password again in a few minutes.');
    }
    if (Date.now() - new Date(challenge.lastSentAt).getTime() < env.OTP_RESEND_COOLDOWN_SECONDS * 1000) {
      throw tooManyRequests(`Wait ${env.OTP_RESEND_COOLDOWN_SECONDS} seconds before requesting another code.`);
    }

    const otp = generateOtp();
    await loginChallengeRepository.refresh(challenge.id, hashOtp(challenge.id, otp), msFromNow(env.otpTtlMs));
    await emailService.sendOtp(challenge.email, 'sign-in', otp);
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
    // The platform administrator is the one account that cannot ask anyone for
    // help, so its link stays valid for a full hour.
    const ttlMs = role === 'PLACENET_ADMIN' ? 60 * 60 * 1000 : env.passwordResetTtlMs;
    await passwordResetRepository.create({
      tokenHash: hashToken(token),
      accountKind: account.kind,
      accountId: account.id,
      email: account.email,
      expiresAt: msFromNow(ttlMs),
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
    if (kind === 'PLACENET_ADMIN') {
      throw forbidden('The platform administrator account cannot be scheduled for deletion.');
    }

    const restored =
      kind === 'RECRUITER'
        ? await deletionRepository.restoreRecruiter(account.id)
        : await deletionRepository.restoreInstitute(account.instituteId ?? '');

    if (!restored) throw gone('This account is no longer scheduled for deletion.');
  },
};
