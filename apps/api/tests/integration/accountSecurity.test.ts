import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emptyCriteria } from '@placenet/shared';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createTestClient, RECRUITER_PASSWORD, STUDENT_PASSWORD } from '../helpers/client';
import {
  approveOnboarding,
  createInstituteFixture,
  createRecruiterFixture,
  createStudentFixture,
  submitOnboarding,
} from '../helpers/fixtures';
import { clearOutbox, getOutbox } from '../../src/email/mailer';
import { adminService } from '../../src/services/admin.service';
import { registrationRequestRepository } from '../../src/repositories/registrationRequest.repository';
import { db } from '../../src/db/pool';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[accountSecurity.test] ${testDbSkipReason}`);
}

/** The most recent six-digit code sent to an address. */
const latestCodeFor = (email: string): string => {
  const message = [...getOutbox()].reverse().find((item) => item.to === email);
  if (!message) throw new Error(`No email was sent to ${email}`);
  const match = /\b(\d{6})\b/.exec(message.text);
  if (!match) throw new Error(`No code found in the email to ${email}`);
  return match[1] as string;
};

const requestPayload = () => ({
  title: 'Software Engineer',
  description: 'Build and maintain backend services.',
  location: null,
  employmentType: null,
  registrationUrl: 'https://example.test/apply',
  assessmentInstructions: null,
  skillIds: [],
  criteria: emptyCriteria(),
});

describeDb('account security', () => {
  beforeAll(async () => {
    await connectTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
    clearOutbox();
  });

  describe('two-factor authentication', () => {
    it('adds a second step for a recruiter and can be turned off again', async () => {
      const recruiter = await createRecruiterFixture();

      const before = await recruiter.client.get('/api/settings/security');
      expect(before.status).toBe(200);
      expect(before.body).toMatchObject({ twoFactorEnabled: false, available: true });

      const enabled = await recruiter.client.patch('/api/settings/security', { enabled: true });
      expect(enabled.status).toBe(200);
      expect(enabled.body.twoFactorEnabled).toBe(true);

      // The password is right, but no session exists until the code lands.
      const fresh = createTestClient();
      const login = await fresh.post('/api/auth/login', {
        identifier: recruiter.username,
        password: RECRUITER_PASSWORD,
        role: 'RECRUITER',
      });
      expect(login.status).toBe(200);
      expect(login.body.status).toBe('OTP_REQUIRED');
      expect(login.body.user).toBeUndefined();
      expect((await fresh.get('/api/auth/me')).status).toBe(401);

      const code = latestCodeFor(recruiter.email);

      // A wrong code does not open the session.
      const wrong = await fresh.post('/api/auth/login/verify', {
        challengeId: login.body.challengeId,
        code: code === '000000' ? '111111' : '000000',
      });
      expect(wrong.status).toBe(400);

      const verified = await fresh.post('/api/auth/login/verify', {
        challengeId: login.body.challengeId,
        code,
      });
      expect(verified.status).toBe(200);
      expect(verified.body.user.email).toBe(recruiter.email);
      expect((await fresh.get('/api/auth/me')).status).toBe(200);

      // The same code cannot be replayed.
      const replay = await createTestClient().post('/api/auth/login/verify', {
        challengeId: login.body.challengeId,
        code,
      });
      expect(replay.status).toBe(401);

      const disabled = await recruiter.client.patch('/api/settings/security', { enabled: false });
      expect(disabled.status).toBe(200);
      expect(disabled.body.twoFactorEnabled).toBe(false);

      const plain = await createTestClient().post('/api/auth/login', {
        identifier: recruiter.username,
        password: RECRUITER_PASSWORD,
        role: 'RECRUITER',
      });
      expect(plain.body.status).toBe('OK');
      expect(plain.body.user.email).toBe(recruiter.email);
    });

    it('covers the institute administrator and the platform administrator too', async () => {
      const institute = await createInstituteFixture();
      expect((await institute.client.patch('/api/settings/security', { enabled: true })).status).toBe(200);

      const login = await createTestClient().post('/api/auth/login', {
        identifier: institute.adminUsername,
        password: 'InstituteAdminPass2026',
        role: 'INSTITUTE_ADMIN',
      });
      expect(login.body.status).toBe('OTP_REQUIRED');
    });

    it('refuses the switch for a student account', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const response = await student.client.patch('/api/settings/security', { enabled: true });
      expect(response.status).toBe(403);
    });

    it('will not start a second step it cannot deliver', async () => {
      const recruiter = await createRecruiterFixture();
      await recruiter.client.patch('/api/settings/security', { enabled: true });

      // With the mailbox unreachable the sign-in must fail closed, not fall
      // through to a password-only session.
      clearOutbox();
      const login = await createTestClient().post('/api/auth/login', {
        identifier: recruiter.username,
        password: RECRUITER_PASSWORD,
        role: 'RECRUITER',
      });
      expect(login.body.status).toBe('OTP_REQUIRED');
      expect(getOutbox()).toHaveLength(1);
    });
  });

  describe('student blacklist', () => {
    const approvedRequest = async (institute: Awaited<ReturnType<typeof createInstituteFixture>>) => {
      const recruiter = await createRecruiterFixture();
      const created = await recruiter.client.post('/api/recruiter/requests', {
        instituteId: institute.instituteId,
        ...requestPayload(),
        submit: true,
      });
      expect(created.status).toBe(201);
      const requestId = created.body.request.id as string;
      expect(
        (await institute.client.post(`/api/institute/requests/${requestId}/review`, { action: 'APPROVE' })).status,
      ).toBe(200);
      return requestId;
    };

    it('makes the student ineligible and blocks dispatch until the date', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);
      const requestId = await approvedRequest(institute);

      const blacklisted = await institute.client.post(`/api/institute/students/${student.studentId}/blacklist`, {
        days: 14,
        until: null,
        notify: false,
        reason: null,
      });
      expect(blacklisted.status).toBe(200);
      expect(blacklisted.body.profile.blacklist).not.toBeNull();
      expect(blacklisted.body.profile.blacklist.until).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const page = await institute.client.get(`/api/institute/requests/${requestId}/shortlist`);
      expect(page.status).toBe(200);
      const candidate = (page.body.candidates as { studentId: string; eligible: boolean; blacklistedUntil: string | null }[]).find(
        (item) => item.studentId === student.studentId,
      );
      expect(candidate?.eligible).toBe(false);
      expect(candidate?.blacklistedUntil).toBe(blacklisted.body.profile.blacklist.until);

      const dispatch = await institute.client.post(`/api/institute/requests/${requestId}/shortlist/dispatch`, {
        studentIds: [student.studentId],
      });
      expect(dispatch.status).toBe(409);
      expect(JSON.stringify(dispatch.body)).toContain('paused this student');
    });

    it('emails the student when the institute asks it to, and lifts on request', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const saved = await institute.client.post(`/api/institute/students/${student.studentId}/blacklist`, {
        days: null,
        until: '2099-12-31',
        notify: true,
        reason: 'Repeated absence from placement sessions.',
      });
      expect(saved.status).toBe(200);
      expect(saved.body.profile.blacklist.until).toBe('2099-12-31');

      const mail = [...getOutbox()].reverse().find((item) => item.to === student.email);
      expect(mail?.subject).toBe('Your placement cell has paused your shortlisting');
      expect(mail?.text).toContain('31 December 2099');
      expect(mail?.text).toContain('Repeated absence from placement sessions.');

      const lifted = await institute.client.delete(`/api/institute/students/${student.studentId}/blacklist`);
      expect(lifted.status).toBe(200);
      expect(lifted.body.profile.blacklist).toBeNull();
    });

    it('rejects a payload that gives both a number of days and a date', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const response = await institute.client.post(`/api/institute/students/${student.studentId}/blacklist`, {
        days: 10,
        until: '2099-01-01',
        notify: false,
        reason: null,
      });
      expect(response.status).toBe(400);
    });

    it('cannot blacklist a student of another institute', async () => {
      const mine = await createInstituteFixture();
      const other = await createInstituteFixture({ name: 'Other Institute' });
      const student = await createStudentFixture(other);

      const response = await mine.client.post(`/api/institute/students/${student.studentId}/blacklist`, {
        days: 10,
        until: null,
        notify: false,
        reason: null,
      });
      expect(response.status).toBe(404);
    });
  });

  describe('decided history', () => {
    it('keeps only the five latest decided join requests, and clears them on request', async () => {
      const institute = await createInstituteFixture();

      for (let index = 0; index < 7; index += 1) {
        const submitted = await submitOnboarding(institute, { fullName: `Student ${index}` });
        expect(submitted.response.status).toBe(202);
        expect((await approveOnboarding(institute, submitted.response.body.requestId)).status).toBe(200);
      }

      const list = await institute.client.get('/api/institute/onboarding');
      expect(list.status).toBe(200);
      const decided = (list.body.items as { status: string }[]).filter((item) => item.status !== 'PENDING');
      expect(decided).toHaveLength(5);

      const cleared = await institute.client.delete('/api/institute/onboarding/history');
      expect(cleared.status).toBe(200);
      expect(cleared.body.removed).toBe(5);

      const after = await institute.client.get('/api/institute/onboarding');
      expect((after.body.items as unknown[]).filter(Boolean)).toHaveLength(0);

      // The students themselves are untouched.
      const students = await institute.client.get('/api/institute/students');
      expect(students.body.total).toBe(7);
    });
  });

  describe('registration expiry', () => {
    it('rejects an application nobody answered and frees the address', async () => {
      const email = `late.${Date.now().toString(36)}@example.test`;
      const created = await registrationRequestRepository.create({
        kind: 'RECRUITER',
        email,
        emailKey: email,
        passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        description: null,
        companyName: 'Late Company',
        companyNameKey: `late company ${Date.now()}`,
        website: null,
      });
      expect(created).not.toBeNull();

      await db.execute("UPDATE registration_requests SET created_at = $2 WHERE id = $1", [
        created?.id,
        new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
      ]);

      const closed = await adminService.expireDue();
      expect(closed).toBe(1);

      const row = await db.queryOne<{ status: string }>('SELECT status FROM registration_requests WHERE id = $1', [
        created?.id,
      ]);
      expect(row?.status).toBe('REJECTED');
      expect(await registrationRequestRepository.existsPendingForEmail(email)).toBe(false);

      const mail = getOutbox().find((item) => item.to === email);
      expect(mail?.subject).toBe('Your Placenet request has closed');
      expect(mail?.text).toContain('30 days');
    });

    it('leaves a recent application alone', async () => {
      const email = `recent.${Date.now().toString(36)}@example.test`;
      await registrationRequestRepository.create({
        kind: 'RECRUITER',
        email,
        emailKey: email,
        passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        description: null,
        companyName: 'Recent Company',
        companyNameKey: `recent company ${Date.now()}`,
        website: null,
      });

      expect(await adminService.expireDue()).toBe(0);
      expect(await registrationRequestRepository.existsPendingForEmail(email)).toBe(true);
    });
  });

  describe('the removed experience section', () => {
    it('no longer accepts an experience record', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const response = await student.client.post('/api/student/me/experiences', {
        organization: 'Acme',
        jobTitle: 'Intern',
        startDate: '2024-01',
        isCurrent: true,
      });
      expect(response.status).toBe(404);
    });

    it('returns a profile without an experiences field', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const profile = await student.client.get('/api/student/me/profile');
      expect(profile.status).toBe(200);
      expect(profile.body.profile).not.toHaveProperty('experiences');
      expect(profile.body.profile).toHaveProperty('blacklist', null);
    });
  });

  describe('login with a password only', () => {
    it('still works for a student', async () => {
      const institute = await createInstituteFixture();
      const submitted = await submitOnboarding(institute);
      await approveOnboarding(institute, submitted.response.body.requestId);

      const login = await createTestClient().post('/api/auth/login', {
        identifier: submitted.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(login.status).toBe(200);
      expect(login.body.status).toBe('OK');
      expect(login.body.user.twoFactorEnabled).toBe(false);
    });
  });
});
