import { env } from '../config/env';
import { logger } from '../lib/logger';
import { sendMail } from '../email/mailer';
import {
  accountDeletedEmail,
  adminNewRequestEmail,
  deletionScheduledEmail,
  hiringRequestInstituteEmail,
  hiringRequestRecruiterEmail,

  onboardingApprovedEmail,
  onboardingExpiredEmail,
  onboardingReceivedEmail,
  onboardingRejectedEmail,
  otpEmail,
  passwordResetEmail,

  requestStatusRecruiterEmail,
  registrationDecisionEmail,
  registrationExpiredEmail,
  registrationReceivedEmail,
  shortlistStudentEmail,
  studentBlacklistedEmail,
  studentRemovalConfirmedEmail,
  studentRemovalScheduledEmail,
  type RenderedEmail,
} from '../email/templates';

/**
 * Mandatory messages (verification, links, password reset, welcome) are always
 * sent and propagate failures: the caller must not tell the user that an email
 * went out when it did not.
 *
 * Optional messages (product and recruitment updates) are gated by the
 * recipient's `emailNotifications` preference and never break the request that
 * triggered them.
 */
async function deliver(to: string, rendered: RenderedEmail): Promise<void> {
  await sendMail({ to, ...rendered });
}

async function deliverOptional(to: string, enabled: boolean, rendered: RenderedEmail, label: string): Promise<void> {
  if (!enabled) {
    logger.info(`Email skipped (${label}): recipient disabled optional notifications`);
    return;
  }
  try {
    await deliver(to, rendered);
  } catch (error) {
    logger.warn(`Email failed (${label})`, { to, reason: error instanceof Error ? error.message : String(error) });
  }
}

export const emailService = {
  isConfigured(): boolean {
    return env.emailConfigured;
  },

  async sendOtp(to: string, purpose: string, otp: string): Promise<void> {
    await deliver(to, otpEmail({ purpose, otp, expiresInMinutes: Math.round(env.otpTtlMs / 60000) }));
  },

  async sendRegistrationRequestReceived(params: { to: string; name: string; kind: 'INSTITUTE' | 'RECRUITER' }): Promise<void> {
    await deliver(params.to, registrationReceivedEmail({ name: params.name, kind: params.kind }));
  },

  /** Approval or rejection, with the admin's remarks. */
  async sendRegistrationDecision(params: {
    to: string;
    name: string;
    kind: 'INSTITUTE' | 'RECRUITER';
    approved: boolean;
    remarks: string | null;
  }): Promise<void> {
    await deliver(
      params.to,
      registrationDecisionEmail({
        name: params.name,
        kind: params.kind,
        approved: params.approved,
        remarks: params.remarks,
        loginUrl: `${env.appBaseUrl}/login`,
      }),
    );
  },

  /** Best effort: a new request is worth an email, but never blocks the request. */
  async notifyAdminOfRequest(params: { kind: 'INSTITUTE' | 'RECRUITER'; name: string; email: string }): Promise<void> {
    await deliver(
      env.PLACENET_ADMIN_EMAIL,
      adminNewRequestEmail({
        kind: params.kind,
        name: params.name,
        email: params.email,
        link: `${env.appBaseUrl}/admin/requests`,
      }),
    );
  },

  /** A registration request nobody answered in time. */
  async sendRegistrationExpired(params: {
    to: string;
    name: string;
    kind: 'INSTITUTE' | 'RECRUITER';
    days: number;
  }): Promise<void> {
    await deliver(
      params.to,
      registrationExpiredEmail({
        name: params.name,
        kind: params.kind,
        days: params.days,
        registerUrl: `${env.appBaseUrl}/register/${params.kind === 'INSTITUTE' ? 'institute' : 'recruiter'}`,
      }),
    );
  },

  /**
   * The placement cell paused this student's shortlisting. Always sent when the
   * institute ticks "inform the student": it is account status, not marketing.
   */
  async sendStudentBlacklisted(params: {
    to: string;
    studentName: string;
    instituteName: string;
    until: string;
    reason: string | null;
  }): Promise<void> {
    await deliver(params.to, studentBlacklistedEmail(params));
  },

  async sendPasswordReset(to: string, link: string): Promise<void> {
    await deliver(to, passwordResetEmail({ link, expiresInMinutes: Math.round(env.passwordResetTtlMs / 60000) }));
  },

  /**
   * The goodbye message. Mandatory and failure-propagating: the deletion flow
   * calls this before touching the database, so a delivery failure aborts the
   * deletion instead of leaving an account removed without a record of it.
   */
  async sendAccountDeleted(params: {
    to: string;
    roleLabel: string;
    email: string;
    removedStudents: number;
  }): Promise<void> {
    await deliver(
      params.to,
      accountDeletedEmail({ roleLabel: params.roleLabel, email: params.email, removedStudents: params.removedStudents }),
    );
  },

  async notifyInstituteNewRequest(params: {
    to: string;
    enabled: boolean;
    instituteName: string;
    recruiterName: string;
    requestTitle: string;
    requestId: string;
  }): Promise<void> {
    await deliverOptional(
      params.to,
      params.enabled,
      hiringRequestInstituteEmail({
        instituteName: params.instituteName,
        recruiterName: params.recruiterName,
        requestTitle: params.requestTitle,
        link: `${env.appBaseUrl}/institute/requests/${params.requestId}`,
      }),
      'institute-new-request',
    );
  },

  async notifyRecruiterSubmitted(params: {
    to: string;
    enabled: boolean;
    recruiterName: string;
    instituteName: string;
    requestTitle: string;
    requestId: string;
  }): Promise<void> {
    await deliverOptional(
      params.to,
      params.enabled,
      hiringRequestRecruiterEmail({
        recruiterName: params.recruiterName,
        instituteName: params.instituteName,
        requestTitle: params.requestTitle,
        link: `${env.appBaseUrl}/recruiter/requests/${params.requestId}`,
      }),
      'recruiter-request-submitted',
    );
  },

  async notifyRecruiterStatus(params: {
    to: string;
    enabled: boolean;
    instituteName: string;
    requestTitle: string;
    statusLabel: string;
    note: string | null;
    requestId: string;
  }): Promise<void> {
    await deliverOptional(
      params.to,
      params.enabled,
      requestStatusRecruiterEmail({
        instituteName: params.instituteName,
        requestTitle: params.requestTitle,
        statusLabel: params.statusLabel,
        note: params.note,
        link: `${env.appBaseUrl}/recruiter/requests/${params.requestId}`,
      }),
      'recruiter-request-status',
    );
  },

  async notifyStudentShortlist(params: {
    to: string;
    enabled: boolean;
    studentName: string;
    recruiterName: string;
    roleTitle: string;
    instituteName: string;
    message: string;
    registrationUrl: string;
  }): Promise<void> {
    await deliverOptional(
      params.to,
      params.enabled,
      shortlistStudentEmail({
        studentName: params.studentName,
        recruiterName: params.recruiterName,
        roleTitle: params.roleTitle,
        instituteName: params.instituteName,
        message: params.message,
        registrationUrl: params.registrationUrl,
        link: `${env.appBaseUrl}/student/requests`,
      }),
      'student-shortlist',
    );
  },

  // ---------------------------------------------------------------------------
  // Student onboarding
  // ---------------------------------------------------------------------------

  async sendOnboardingReceived(params: { to: string; studentName: string; instituteName: string }): Promise<void> {
    await deliver(params.to, onboardingReceivedEmail(params));
  },

  async sendOnboardingApproved(params: { to: string; studentName: string; instituteName: string }): Promise<void> {
    await deliver(
      params.to,
      onboardingApprovedEmail({
        studentName: params.studentName,
        instituteName: params.instituteName,
        loginUrl: `${env.appBaseUrl}/login`,
      }),
    );
  },

  async sendOnboardingRejected(params: { to: string; studentName: string; instituteName: string }): Promise<void> {
    await deliver(params.to, onboardingRejectedEmail(params));
  },

  async sendOnboardingExpired(params: { to: string; studentName: string; instituteName: string }): Promise<void> {
    await deliver(params.to, onboardingExpiredEmail(params));
  },

  // ---------------------------------------------------------------------------
  // Scheduled deletion
  // ---------------------------------------------------------------------------

  async sendDeletionScheduled(params: { to: string; roleLabel: string; deletionDate: string }): Promise<void> {
    await deliver(params.to, deletionScheduledEmail({ roleLabel: params.roleLabel, deletionDate: params.deletionDate }));
  },

  async sendStudentRemovalScheduled(params: {
    to: string;
    studentName: string;
    instituteName: string;
    deletionDate: string;
  }): Promise<void> {
    await deliver(params.to, studentRemovalScheduledEmail(params));
  },

  async sendStudentRemovalConfirmed(params: { to: string; studentName: string; instituteName: string }): Promise<void> {
    await deliver(params.to, studentRemovalConfirmedEmail(params));
  },
};
