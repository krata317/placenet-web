import type { OnboardingRequestSummary } from '@placenet/shared';
import { rollNumberKey } from '@placenet/shared';
import { isConstraintError } from '../db/pool';
import { invalidateEvaluation } from '../lib/evaluationCache';
import { AppError, conflict, notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { instituteRepository } from '../repositories/institute.repository';
import { onboardingRepository } from '../repositories/onboarding.repository';
import { emailService } from './email.service';

/** Email failures never undo a decision; they are logged instead. */
async function send(label: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    logger.warn(`Email failed (${label})`, { reason: error instanceof Error ? error.message : String(error) });
  }
}

export const onboardingService = {
  async list(instituteId: string, q = ''): Promise<OnboardingRequestSummary[]> {
    return onboardingRepository.listForInstitute(instituteId, q.trim().toLowerCase());
  },

  async countPending(instituteId: string): Promise<number> {
    return onboardingRepository.countPending(instituteId);
  },

  /**
   * The "Clear" button next to the decided requests. Approved rows duplicate the
   * student record and rejected ones were already explained by email, so the
   * placement team can drop them at any time.
   */
  async clearHistory(instituteId: string): Promise<number> {
    return onboardingRepository.clearDecided(instituteId);
  },

  /**
   * Approves several requests in one call. Each one is independent, so a single
   * bad row does not stop the rest; the caller gets a per-request result.
   */
  async approveMany(
    adminId: string,
    instituteId: string,
    requestIds: string[],
  ): Promise<{ approved: number; failed: { id: string; message: string }[] }> {
    const failed: { id: string; message: string }[] = [];
    let approved = 0;

    for (const requestId of requestIds) {
      try {
        await this.decide({
          adminId,
          instituteId,
          requestId,
          action: 'APPROVE',
          note: null,
          block: false,
          background: true,
        });
        approved += 1;
      } catch (error) {
        failed.push({
          id: requestId,
          message: error instanceof AppError ? error.message : 'Could not approve this request.',
        });
      }
    }

    return { approved, failed };
  },

  /** Corrects the registration number before the decision is made. */
  async updateRollNumber(instituteId: string, requestId: string, rollNumber: string): Promise<void> {
    const request = await onboardingRepository.findPending(instituteId, requestId);
    if (!request) throw notFound('That request is no longer waiting for a decision.');

    const key = rollNumberKey(rollNumber);
    if (key === request.rollNumberKey) return;

    if (await onboardingRepository.rollNumberTaken(instituteId, key)) {
      throw conflict('That registration number is already in use at this institute.');
    }

    const updated = await onboardingRepository.updateRollNumber(instituteId, requestId, rollNumber.trim(), key);
    if (!updated) throw notFound('That request is no longer waiting for a decision.');
  },

  /**
   * Approving creates the account immediately, with the password the student
   * chose. Rejecting closes the request and blocks the address for this
   * institute only.
   */
  async decide(input: {
    adminId: string;
    instituteId: string;
    requestId: string;
    action: 'APPROVE' | 'REJECT';
    note: string | null;
    block: boolean;
    /** Bulk approvals return immediately and let the emails drain in the background. */
    background?: boolean;
  }): Promise<{ status: 'APPROVED' | 'REJECTED' }> {
    const institute = await instituteRepository.findById(input.instituteId);
    if (!institute) throw notFound("We couldn't find that institute.");

    if (input.action === 'APPROVE') {
      let approved: Awaited<ReturnType<typeof onboardingRepository.approve>>;
      try {
        approved = await onboardingRepository.approve({
          instituteId: input.instituteId,
          requestId: input.requestId,
          adminId: input.adminId,
        });
      } catch (error) {
        if (isConstraintError(error)) {
          throw conflict('That email or registration number is already in use at this institute.');
        }
        throw error;
      }
      if (!approved) throw notFound('That request is no longer waiting for a decision.');

      // A new student changes what the candidate list should contain.
      invalidateEvaluation(input.instituteId);

      const notify = () =>
        emailService.sendOnboardingApproved({
          to: approved.request.email,
          studentName: approved.request.fullName,
          instituteName: institute.name,
        });

      if (input.background) {
        void send('onboarding-approved', notify);
      } else {
        await send('onboarding-approved', notify);
      }
      // Only the newest few decisions are kept, so the table cannot grow.
      await onboardingRepository.pruneDecided(input.instituteId);
      return { status: 'APPROVED' };
    }

    const rejected = await onboardingRepository.reject({
      instituteId: input.instituteId,
      requestId: input.requestId,
      adminId: input.adminId,
      note: input.note,
      block: input.block,
    });
    if (!rejected) throw notFound('That request is no longer waiting for a decision.');

    await send('onboarding-rejected', () =>
      emailService.sendOnboardingRejected({
        to: rejected.email,
        studentName: rejected.fullName,
        instituteName: institute.name,
      }),
    );
    await onboardingRepository.pruneDecided(input.instituteId);
    return { status: 'REJECTED' };
  },

  /**
   * Closes requests that were never reviewed. An expiry is not a rejection:
   * the address is not banned and the student may apply again.
   */
  async expireDue(now: string): Promise<number> {
    const expired = await onboardingRepository.expireDue(now);
    for (const request of expired) {
      const institute = await instituteRepository.findById(request.instituteId);
      await send('onboarding-expired', () =>
        emailService.sendOnboardingExpired({
          to: request.email,
          studentName: request.fullName,
          instituteName: institute?.name ?? 'your institute',
        }),
      );
    }
    return expired.length;
  },
};
