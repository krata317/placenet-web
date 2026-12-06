import type { RegistrationStartResult, RegistrationSubmitResult, RegistrationVerifyResult } from '@placenet/shared';
import { companyNameKey } from '@placenet/shared';
import { env } from '../config/env';
import { badRequest, conflict, emailUnavailable, gone, notFound, tooManyRequests } from '../lib/errors';
import { logger } from '../lib/logger';
import { hashPassword } from '../lib/password';
import { generateOtp, generateToken, hashOtp, hashToken, isExpired, msFromNow, verifyOtpHash } from '../lib/tokens';
import { findInstitution } from '../data/aishe';
import { accountRepository } from '../repositories/account.repository';
import { instituteRepository } from '../repositories/institute.repository';
import { recruiterRepository } from '../repositories/recruiter.repository';
import { registrationRepository, type PendingRegistration } from '../repositories/registration.repository';
import { registrationRequestRepository } from '../repositories/registrationRequest.repository';
import { emailService } from './email.service';

function assertEmailTransport(): void {
  if (!emailService.isConfigured()) {
    throw emailUnavailable(
      'Email delivery is not configured on this server, so verification codes cannot be sent. Ask the administrator to configure SMTP.',
    );
  }
}

async function assertEmailAvailable(email: string): Promise<void> {
  if (await accountRepository.emailExists(email)) {
    throw conflict(
      'An account already uses this email address. Sign in instead, or use “Forgot password” if you cannot remember your password.',
    );
  }
  if (await registrationRequestRepository.existsPendingForEmail(email)) {
    throw conflict('A registration from this email address is already waiting for review.');
  }
}

/** Issues the single-use token that authorises the request step. */
async function issueRequestToken(pending: PendingRegistration): Promise<RegistrationVerifyResult> {
  const token = generateToken();
  const expiresAt = msFromNow(env.registrationTokenTtlMs);
  const updated = await registrationRepository.markVerified(pending.id, hashToken(token), expiresAt);
  if (!updated) throw notFound('This registration is no longer available');
  return { requestToken: token, expiresAt };
}

export const registrationService = {
  // -------------------------------------------------------------------------
  // Step 1 — details, then a code by email
  // -------------------------------------------------------------------------
  async startInstitute(input: { aisheCode: string; email: string; password: string }): Promise<RegistrationStartResult> {
    assertEmailTransport();

    const institution = findInstitution(input.aisheCode);
    if (!institution) {
      throw badRequest('Choose your institute from the list.');
    }

    const existing = await instituteRepository.findByAisheCode(institution.aisheCode);
    if (existing) {
      throw conflict(
        `${institution.name} is already on Placenet. Sign in as its administrator, or use “Forgot password”.`,
      );
    }

    await assertEmailAvailable(input.email);

    const otp = generateOtp();
    const pendingKey = `INSTITUTE:${institution.aisheCode}`;

    // A second person cannot silently take over an in-progress registration:
    // the pending record is keyed by the institute, so refreshing it would
    // invalidate the first person's code without telling them.
    const inProgress = await registrationRepository.findActiveByKey(pendingKey);
    if (inProgress && inProgress.email !== input.email) {
      const age = Date.now() - new Date(inProgress.updatedAt).getTime();
      if (age < env.registrationTokenTtlMs) {
        throw conflict(
          'A registration for this institute is already in progress. If you did not start it, try again in about an hour.',
        );
      }
    }

    const pending = await registrationRepository.startPending({
      type: 'INSTITUTE',
      pendingKey,
      email: input.email,
      aisheCode: institution.aisheCode,
      instituteName: institution.name,
      state: institution.state,
      district: institution.district,
      passwordHash: await hashPassword(input.password),
      otpHash: hashOtp(pendingKey, otp),
      otpExpiresAt: msFromNow(env.otpTtlMs),
    });

    await emailService.sendOtp(input.email, 'institute registration', otp);

    return {
      pendingId: pending.id,
      email: input.email,
      expiresAt: pending.otpExpiresAt as string,
      institution,
    };
  },

  async startRecruiter(input: {
    companyName: string;
    website: string | null;
    email: string;
    password: string;
  }): Promise<RegistrationStartResult> {
    assertEmailTransport();

    const key = companyNameKey(input.companyName);
    const existing = await recruiterRepository.findByCompanyKey(key);
    if (existing) {
      throw conflict(
        `${existing.companyName} is already registered as a recruiter. Sign in instead, or use “Forgot password”.`,
      );
    }

    await assertEmailAvailable(input.email);

    const otp = generateOtp();
    const pendingKey = `RECRUITER:${key}`;

    const inProgress = await registrationRepository.findActiveByKey(pendingKey);
    if (inProgress && inProgress.email !== input.email) {
      const age = Date.now() - new Date(inProgress.updatedAt).getTime();
      if (age < env.registrationTokenTtlMs) {
        throw conflict(
          'A registration for this company is already in progress. If you did not start it, try again in about an hour.',
        );
      }
    }

    const pending = await registrationRepository.startPending({
      type: 'RECRUITER',
      pendingKey,
      email: input.email,
      companyName: input.companyName,
      companyNameKey: key,
      website: input.website,
      passwordHash: await hashPassword(input.password),
      otpHash: hashOtp(pendingKey, otp),
      otpExpiresAt: msFromNow(env.otpTtlMs),
    });

    await emailService.sendOtp(input.email, 'recruiter registration', otp);

    return { pendingId: pending.id, email: input.email, expiresAt: pending.otpExpiresAt as string };
  },

  // -------------------------------------------------------------------------
  // Step 2 — verify the code, receive the request token
  // -------------------------------------------------------------------------
  async verifyOtp(input: { pendingId: string; code: string }): Promise<RegistrationVerifyResult> {
    const pending = await registrationRepository.findById(input.pendingId);
    if (!pending) throw notFound('This registration could not be found. Start again.');

    if (pending.status !== 'AWAITING_OTP') {
      throw conflict('This email is already verified. Continue with the request, or start again.');
    }
    if (isExpired(pending.otpExpiresAt)) {
      throw gone('That code has expired. Request a new code.');
    }
    if (pending.otpAttempts >= env.OTP_MAX_ATTEMPTS) {
      throw tooManyRequests('Too many incorrect codes. Request a new code.');
    }

    const matches = pending.otpHash ? verifyOtpHash(pending.pendingKey, input.code, pending.otpHash) : false;
    if (!matches) {
      const attempts = await registrationRepository.recordFailedAttempt(pending.id);
      const remaining = Math.max(0, env.OTP_MAX_ATTEMPTS - attempts);
      throw badRequest(
        remaining > 0
          ? `That code is not correct. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'That code is not correct. Request a new code.',
      );
    }

    return issueRequestToken(pending);
  },

  async resendOtp(input: { pendingId: string }): Promise<{ ok: true }> {
    assertEmailTransport();

    const pending = await registrationRepository.findById(input.pendingId);
    if (!pending) throw notFound('This registration could not be found. Start again.');
    if (pending.status !== 'AWAITING_OTP') {
      throw conflict('This email is already verified.');
    }
    if (pending.otpResends >= env.OTP_MAX_RESENDS) {
      throw tooManyRequests('You have requested too many codes. Start the registration again in a few minutes.');
    }
    if (pending.otpLastSentAt && Date.now() - new Date(pending.otpLastSentAt).getTime() < env.OTP_RESEND_COOLDOWN_SECONDS * 1000) {
      throw tooManyRequests(
        `Wait ${env.OTP_RESEND_COOLDOWN_SECONDS} seconds before requesting another code.`,
      );
    }

    const otp = generateOtp();
    await registrationRepository.refreshOtp(pending.id, hashOtp(pending.pendingKey, otp), msFromNow(env.otpTtlMs));
    await emailService.sendOtp(
      pending.email,
      pending.type === 'INSTITUTE' ? 'institute registration' : 'recruiter registration',
      otp,
    );
    return { ok: true };
  },

  // -------------------------------------------------------------------------
  // Step 3 — file the request for the Placenet admin
  // -------------------------------------------------------------------------
  async submitRequest(input: { token: string; description: string | null }): Promise<RegistrationSubmitResult> {
    const pending = await registrationRepository.consumeToken(hashToken(input.token), new Date().toISOString());
    if (!pending) {
      throw gone('This registration has expired or was already sent. Start again.');
    }

    try {
      // Re-check the authoritative state: the request may have been approved
      // (or another request filed) while this person was verifying their email.
      if (pending.type === 'INSTITUTE') {
        if (!pending.aisheCode || !pending.instituteName) {
          throw badRequest('This registration is missing its institute.');
        }
        const institution = findInstitution(pending.aisheCode);
        if (!institution) throw badRequest('That institute is no longer in the directory.');
        if (await instituteRepository.findByAisheCode(institution.aisheCode)) {
          throw conflict('This institute is already on Placenet. Sign in instead.');
        }
        if (!pending.passwordHash) throw badRequest('This registration is missing its password.');
        await assertEmailAvailable(pending.email);
      } else {
        if (!pending.companyName || !pending.companyNameKey) {
          throw badRequest('This registration is missing its company name.');
        }
        if (await recruiterRepository.findByCompanyKey(pending.companyNameKey)) {
          throw conflict('This company is already registered. Sign in instead.');
        }
        if (!pending.passwordHash) throw badRequest('This registration is missing its password.');
        await assertEmailAvailable(pending.email);
      }

      const request = await registrationRequestRepository.create({
        kind: pending.type,
        email: pending.email,
        emailKey: pending.email,
        passwordHash: pending.passwordHash as string,
        description: input.description,
        instituteName: pending.instituteName,
        aisheCode: pending.aisheCode,
        state: pending.state,
        district: pending.district,
        companyName: pending.companyName,
        companyNameKey: pending.companyNameKey,
        website: pending.website,
      });

      if (!request) {
        throw conflict('A request for this institute or company is already waiting for review.');
      }

      await registrationRepository.deleteById(pending.id);

      await emailService
        .sendRegistrationRequestReceived({
          to: pending.email,
          name: pending.type === 'INSTITUTE' ? pending.instituteName ?? 'your institute' : pending.companyName ?? 'your company',
          kind: pending.type,
        })
        .catch((error: unknown) =>
          logger.warn('Registration receipt email failed', {
            reason: error instanceof Error ? error.message : String(error),
          }),
        );

      await emailService
        .notifyAdminOfRequest({
          kind: pending.type,
          name: pending.type === 'INSTITUTE' ? pending.instituteName ?? 'Institute' : pending.companyName ?? 'Company',
          email: pending.email,
        })
        .catch((error: unknown) =>
          logger.warn('Admin notification email failed', {
            reason: error instanceof Error ? error.message : String(error),
          }),
        );

      return { requestId: request.id, status: 'PENDING' };
    } catch (error) {
      // Give the token back so a fixable mistake does not force a new code.
      await registrationRepository.releaseToken(pending.id).catch(() => undefined);
      throw error;
    }
  },
};
