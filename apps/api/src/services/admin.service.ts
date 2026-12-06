import type { AdminInstituteRow, AdminRecruiterRow, AdminStats, RegistrationRequestKind, RegistrationRequestSummary, RegistrationRequestStatus } from '@placenet/shared';
import { adminRepository } from '../repositories/admin.repository';
import { registrationRequestRepository } from '../repositories/registrationRequest.repository';
import { conflict, notFound } from '../lib/errors';
import { emailService } from './email.service';
import { logger } from '../lib/logger';

export const adminService = {
  async stats(): Promise<AdminStats> {
    return adminRepository.stats();
  },

  async listInstitutes(): Promise<AdminInstituteRow[]> {
    return adminRepository.listInstitutes();
  },

  async listRecruiters(): Promise<AdminRecruiterRow[]> {
    return adminRepository.listRecruiters();
  },

  async listRequests(filters: { status: RegistrationRequestStatus | null; kind: RegistrationRequestKind | null }): Promise<RegistrationRequestSummary[]> {
    return registrationRequestRepository.list(filters);
  },

  /**
   * Approves or rejects one request. Approval creates the account in the same
   * transaction; either way the applicant gets an email with the admin's remarks.
   */
  async decide(
    adminId: string,
    requestId: string,
    action: 'APPROVE' | 'REJECT',
    remarks: string | null,
  ): Promise<RegistrationRequestSummary> {
    const request = await registrationRequestRepository.findById(requestId);
    if (!request) throw notFound("We couldn't find that request.");
    if (request.status !== 'PENDING') {
      throw conflict('This request has already been decided.');
    }

    if (action === 'REJECT') {
      const decided = await registrationRequestRepository.decide({
        id: requestId,
        status: 'REJECTED',
        remarks,
        adminId,
      });
      if (!decided) throw conflict('This request has already been decided.');

      await emailService
        .sendRegistrationDecision({
          to: decided.email,
          name: decided.kind === 'INSTITUTE' ? decided.instituteName ?? 'your institute' : decided.companyName ?? 'your company',
          kind: decided.kind,
          approved: false,
          remarks,
        })
        .catch((error: unknown) =>
          logger.warn('Registration decision email failed', {
            reason: error instanceof Error ? error.message : String(error),
          }),
        );

      return this.summaryFor(requestId);
    }

    const result = await registrationRequestRepository.approve({ id: requestId, remarks, adminId });
    if (result.status === 'missing') throw conflict('This request has already been decided.');
    if (result.status === 'conflict') {
      throw conflict(
        'This institute or company was registered, or the email was taken, while the request was waiting. Reject it and ask the applicant to register again.',
      );
    }

    await emailService
      .sendRegistrationDecision({ to: result.email, name: result.name, kind: result.kind, approved: true, remarks })
      .catch((error: unknown) =>
        logger.warn('Registration decision email failed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );

    return this.summaryFor(requestId);
  },

  async summaryFor(requestId: string): Promise<RegistrationRequestSummary> {
    const found = await registrationRequestRepository.findSummaryById(requestId);
    if (!found) throw notFound("We couldn't find that request.");
    return found;
  },
};
