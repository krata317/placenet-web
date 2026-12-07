import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import {
  createTestClient,
  ADMIN_PASSWORD,
  RECRUITER_PASSWORD,
  STUDENT_PASSWORD,
} from '../helpers/client';
import { createInstituteFixture, createRecruiterFixture, createStudentFixture } from '../helpers/fixtures';
import { clearOutbox, getOutbox } from '../../src/email/mailer';
import { emailService } from '../../src/services/email.service';
import { accountDeletionService } from '../../src/services/accountDeletion.service';
import { db } from '../../src/db/pool';
import { emptyCriteria } from '@placenet/shared';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[deletion.test] ${testDbSkipReason}`);
}

const REGISTRATION_URL = 'https://example.test/apply';

const requestPayload = () => ({
  title: 'Software Engineer',
  description: 'Build services',
  location: 'Bengaluru',
  employmentType: 'FULL_TIME',
  registrationUrl: REGISTRATION_URL,
  assessmentInstructions: null,
  skillIds: [],
  criteria: emptyCriteria(),
});

/** Creates a request and has the institute approve it. */
async function approvedRequest(
  institute: Awaited<ReturnType<typeof createInstituteFixture>>,
  recruiterClient: Awaited<ReturnType<typeof createRecruiterFixture>>['client'],
) {
  const created = await recruiterClient.post('/api/recruiter/requests', {
    instituteId: institute.instituteId,
    ...requestPayload(),
    title: 'Graduate hiring drive',
    submit: true,
  });
  expect(created.status).toBe(201);
  const requestId = created.body.request.id as string;
  const approve = await institute.client.post(`/api/institute/requests/${requestId}/review`, { action: 'APPROVE' });
  expect(approve.status).toBe(200);
  return { requestId };
}

/** Moves every scheduled deletion into the past and runs the housekeeping pass. */
async function finaliseDueNow(): Promise<number> {
  const past = new Date(Date.now() - 1000).toISOString();
  await db.execute('UPDATE accounts SET deletion_scheduled_at = $1 WHERE deletion_scheduled_at IS NOT NULL', [past]);
  await db.execute('UPDATE institutes SET deletion_scheduled_at = $1 WHERE deletion_scheduled_at IS NOT NULL', [past]);
  return accountDeletionService.finaliseDue(new Date().toISOString());
}

describeDb('scheduled account deletion', () => {
  beforeAll(async () => {
    await connectTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
    clearOutbox();
    vi.restoreAllMocks();
  });

  it('does not let a student delete their own account', async () => {
    const institute = await createInstituteFixture();
    const student = await createStudentFixture(institute);

    const attempt = await student.client.post('/api/settings/delete-account', {
      password: STUDENT_PASSWORD,
      confirm: 'DELETE',
    });

    expect(attempt.status).toBe(403);
    expect(attempt.body.error.message).toMatch(/placement cell/i);
    expect((await student.client.get('/api/auth/me')).status).toBe(200);
  });

  describe('a student removed by the institute', () => {
    it('refuses a wrong institute password and changes nothing', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const attempt = await institute.client.post(`/api/institute/students/${student.studentId}/schedule-deletion`, {
        password: 'NotMyPassword2026',
        confirm: 'DELETE',
      });

      expect(attempt.status).toBe(400);
      expect(attempt.body.error.message).toMatch(/password/i);
      expect((await student.client.get('/api/auth/me')).status).toBe(200);
      expect((await institute.client.get('/api/institute/students')).body.items[0].pendingDeletion).toBe(false);
    });

    it('hides the student immediately, keeps them in the institute list, and allows a restore', async () => {
      const institute = await createInstituteFixture();
      const recruiter = await createRecruiterFixture();
      const student = await createStudentFixture(institute, 'Asha Verma');
      const { requestId } = await approvedRequest(institute, recruiter.client);

      await institute.client.put(`/api/institute/requests/${requestId}/shortlist`, { studentIds: [student.studentId] });
      clearOutbox();

      const scheduled = await institute.client.post(`/api/institute/students/${student.studentId}/schedule-deletion`, {
        password: ADMIN_PASSWORD,
        confirm: 'DELETE',
      });
      expect(scheduled.status).toBe(200);
      expect(scheduled.body.deletionScheduledAt).toBeTruthy();

      // The student is told the date.
      const notice = getOutbox().find((message) => message.to === student.email);
      expect(notice?.subject).toMatch(/scheduled/i);

      // Signed out, but still able to sign in to see the scheduled screen.
      expect((await student.client.get('/api/auth/me')).status).toBe(401);
      const relogin = await createTestClient().post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(relogin.status).toBe(200);
      expect(relogin.body.user.deletionScheduledAt).toBeTruthy();

      // Hidden from every normal student surface.
      const hidden = await createTestClient();
      const session = await hidden.post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(session.status).toBe(200);
      expect((await hidden.get('/api/student/me/profile')).status).toBe(404);

      // Still visible to the institute, flagged, and openable only as a scheduled record.
      const list = await institute.client.get('/api/institute/students');
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ id: student.studentId, pendingDeletion: true });
      const detail = await institute.client.get(`/api/institute/students/${student.studentId}`);
      expect(detail.body.pendingDeletion).toBe(true);
      expect(detail.body.deletionScheduledAt).toBeTruthy();

      // Restore brings everything back at once.
      const restored = await institute.client.post(`/api/institute/students/${student.studentId}/restore`);
      expect(restored.status).toBe(200);

      const after = await institute.client.get('/api/institute/students');
      expect(after.body.items[0].pendingDeletion).toBe(false);

      // The old session was ended when the removal was scheduled; signing in works again.
      const studentClient = createTestClient();
      const login = await studentClient.post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(login.status).toBe(200);
      expect(login.body.user.deletionScheduledAt).toBeNull();
      expect((await studentClient.get('/api/student/me/profile')).status).toBe(200);
    });

    it('anonymises the student once the grace period ends', async () => {
      const institute = await createInstituteFixture();
      const recruiter = await createRecruiterFixture();
      const student = await createStudentFixture(institute, 'Asha Verma');
      const { requestId } = await approvedRequest(institute, recruiter.client);
      await institute.client.put(`/api/institute/requests/${requestId}/shortlist`, { studentIds: [student.studentId] });

      await institute.client.post(`/api/institute/students/${student.studentId}/schedule-deletion`, {
        password: ADMIN_PASSWORD,
        confirm: 'DELETE',
      });

      const finalised = await finaliseDueNow();
      expect(finalised).toBe(1);

      // Gone from the active list and from sign-in.
      const students = await institute.client.get('/api/institute/students');
      expect(students.body.items).toHaveLength(0);
      const login = await createTestClient().post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(login.status).toBe(401);

      // The tombstone survives, and the student no longer appears as a candidate.
      const page = await institute.client.get(`/api/institute/requests/${requestId}/shortlist`);
      expect(page.status).toBe(200);
      expect(page.body.candidates.some((candidate: { studentId: string }) => candidate.studentId === student.studentId)).toBe(false);

      const tombstone = await db.queryOne<{ institute_id: string }>(
        'SELECT institute_id FROM students WHERE id = $1 AND deleted_at IS NOT NULL',
        [student.studentId],
      );
      expect(tombstone?.institute_id).toBe(institute.instituteId);
    });

    it('does not let a student restore themselves from a reset link', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      await institute.client.post(`/api/institute/students/${student.studentId}/schedule-deletion`, {
        password: ADMIN_PASSWORD,
        confirm: 'DELETE',
      });
      clearOutbox();

      await createTestClient().post('/api/auth/password-reset/request', { email: student.email, role: 'STUDENT' });
      const message = getOutbox().find((entry) => entry.to === student.email);
      const token = /token=([A-Za-z0-9_-]+)/.exec(message?.text ?? '')?.[1];

      const context = await createTestClient().get(`/api/auth/password-reset/context?token=${token}`);
      expect(context.body.state).toBe('SCHEDULED');
      expect(context.body.role).toBe('STUDENT');

      const restore = await createTestClient().post('/api/auth/password-reset/restore', { token });
      expect(restore.status).toBe(403);
    });

    it('deletes even when the goodbye email fails', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      await institute.client.post(`/api/institute/students/${student.studentId}/schedule-deletion`, {
        password: ADMIN_PASSWORD,
        confirm: 'DELETE',
      });

      vi.spyOn(emailService, 'sendAccountDeleted').mockRejectedValue(new Error('SMTP down'));
      const finalised = await finaliseDueNow();

      expect(finalised).toBe(1);
      expect((await institute.client.get('/api/institute/students')).body.items).toHaveLength(0);
    });
  });

  describe('a recruiter deleting their own account', () => {
    it('refuses a wrong password and keeps the account working', async () => {
      const recruiter = await createRecruiterFixture();

      const attempt = await recruiter.client.post('/api/settings/delete-account', {
        password: 'NotMyPassword2026',
        confirm: 'DELETE',
      });
      expect(attempt.status).toBe(400);
      expect((await recruiter.client.get('/api/auth/me')).status).toBe(200);
    });

    it('hides the account, makes requests read-only, and can be cancelled', async () => {
      const institute = await createInstituteFixture();
      const recruiter = await createRecruiterFixture();
      const { requestId } = await approvedRequest(institute, recruiter.client);

      const scheduled = await recruiter.client.post('/api/settings/delete-account', {
        password: RECRUITER_PASSWORD,
        confirm: 'DELETE',
      });
      expect(scheduled.status).toBe(200);
      expect(scheduled.body.deletionScheduledAt).toBeTruthy();

      // Signed out, and the institute sees the request as read-only.
      expect((await recruiter.client.get('/api/auth/me')).status).toBe(401);
      const detail = await institute.client.get(`/api/institute/requests/${requestId}`);
      expect(detail.body.request.recruiterDeleted).toBe(true);

      // Signing in reaches the scheduled screen rather than the portal.
      const client = createTestClient();
      const login = await client.post('/api/auth/login', {
        identifier: recruiter.username,
        password: RECRUITER_PASSWORD,
        role: 'RECRUITER',
      });
      expect(login.status).toBe(200);
      expect(login.body.user.deletionScheduledAt).toBeTruthy();

      const cancel = await client.post('/api/settings/deletion/cancel');
      expect(cancel.status).toBe(200);

      const after = await client.get('/api/auth/me');
      expect(after.body.user.deletionScheduledAt).toBeNull();
      expect((await institute.client.get(`/api/institute/requests/${requestId}`)).body.request.recruiterDeleted).toBe(false);
    });

    it('is anonymised after the grace period, and their open requests are closed', async () => {
      const institute = await createInstituteFixture();
      const recruiter = await createRecruiterFixture();
      const { requestId } = await approvedRequest(institute, recruiter.client);

      // A second request still waiting for a decision when the account goes.
      const pending = await recruiter.client.post('/api/recruiter/requests', {
        instituteId: institute.instituteId,
        ...requestPayload(),
        title: 'Second drive',
        submit: true,
      });
      const pendingId = pending.body.request.id as string;

      await recruiter.client.post('/api/settings/delete-account', {
        password: RECRUITER_PASSWORD,
        confirm: 'DELETE',
      });
      const finalised = await finaliseDueNow();
      expect(finalised).toBe(1);

      const login = await createTestClient().post('/api/auth/login', {
        identifier: recruiter.username,
        password: RECRUITER_PASSWORD,
        role: 'RECRUITER',
      });
      expect(login.status).toBe(401);

      const detail = await institute.client.get(`/api/institute/requests/${requestId}`);
      expect(detail.body.request.recruiterDeleted).toBe(true);
      expect(detail.body.request.recruiterName).toBeNull();

      // The undecidable request is closed instead of blocking the queue forever.
      const closed = await institute.client.get(`/api/institute/requests/${pendingId}`);
      expect(closed.body.request.status).toBe('REJECTED');
      expect(closed.body.request.reviewNote).toMatch(/account was deleted/i);

      const queue = await institute.client.get('/api/institute/stats');
      expect(queue.body.requestsAwaitingReview).toBe(0);
    });
    it('can restore itself from a password-reset link, then reset', async () => {
      const recruiter = await createRecruiterFixture();

      await recruiter.client.post('/api/settings/delete-account', {
        password: RECRUITER_PASSWORD,
        confirm: 'DELETE',
      });
      clearOutbox();

      await createTestClient().post('/api/auth/password-reset/request', { email: recruiter.email, role: 'RECRUITER' });
      const message = getOutbox().find((entry) => entry.to === recruiter.email);
      const token = /token=([A-Za-z0-9_-]+)/.exec(message?.text ?? '')?.[1];
      expect(token).toBeTruthy();

      const context = await createTestClient().get(`/api/auth/password-reset/context?token=${token}`);
      expect(context.body.state).toBe('SCHEDULED');

      const restore = await createTestClient().post('/api/auth/password-reset/restore', { token });
      expect(restore.status).toBe(200);

      const after = await createTestClient().get(`/api/auth/password-reset/context?token=${token}`);
      expect(after.body.state).toBe('OK');

      const complete = await createTestClient().post('/api/auth/password-reset/complete', {
        token,
        password: 'BrandNewPass2026',
      });
      expect(complete.status).toBe(200);

      const login = await createTestClient().post('/api/auth/login', {
        identifier: recruiter.username,
        password: 'BrandNewPass2026',
        role: 'RECRUITER',
      });
      expect(login.status).toBe(200);
      expect(login.body.user.deletionScheduledAt).toBeNull();
    });
  });

  describe('an institute deleting itself', () => {
    it('freezes its students, restores everything on cancel', async () => {
      const institute = await createInstituteFixture();
      const student = await createStudentFixture(institute);

      const scheduled = await institute.client.post('/api/settings/delete-account', {
        password: ADMIN_PASSWORD,
        confirm: 'DELETE',
      });
      expect(scheduled.status).toBe(200);

      // Admin and student are both signed out.
      expect((await institute.client.get('/api/auth/me')).status).toBe(401);
      expect((await student.client.get('/api/auth/me')).status).toBe(401);

      // The admin can sign in to the scheduled screen but has no portal.
      const adminClient = createTestClient();
      const login = await adminClient.post('/api/auth/login', {
        identifier: institute.adminUsername,
        password: ADMIN_PASSWORD,
        role: 'INSTITUTE_ADMIN',
      });
      expect(login.status).toBe(200);
      expect(login.body.user.deletionScheduledAt).toBeTruthy();
      expect((await adminClient.get('/api/institute/stats')).status).toBe(403);

      // The student is suspended with the institute.
      const studentLogin = await createTestClient().post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(studentLogin.status).toBe(200);
      expect(studentLogin.body.user.deletionScheduledAt).toBeTruthy();

      const cancel = await adminClient.post('/api/settings/deletion/cancel');
      expect(cancel.status).toBe(200);

      expect((await adminClient.get('/api/institute/stats')).status).toBe(200);

      const resumedClient = createTestClient();
      const resumed = await resumedClient.post('/api/auth/login', {
        identifier: student.email,
        password: STUDENT_PASSWORD,
        role: 'STUDENT',
      });
      expect(resumed.status).toBe(200);
      expect(resumed.body.user.deletionScheduledAt).toBeNull();
      expect((await resumedClient.get('/api/student/me/profile')).status).toBe(200);
    });

    it('removes the institute, its administrator and its students after the grace period', async () => {
      const doomed = await createInstituteFixture({ name: 'Doomed Institute' });
      const survivor = await createInstituteFixture({ name: 'Survivor Institute' });
      const recruiter = await createRecruiterFixture();

      await doomed.client.post('/api/institute/skills', { name: 'JavaScript' });
      const doomedStudent = await createStudentFixture(doomed, 'Asha Verma');
      const survivorStudent = await createStudentFixture(survivor, 'Rohit Sharma');
      const { requestId } = await approvedRequest(doomed, recruiter.client);

      await doomed.client.post('/api/settings/delete-account', { password: ADMIN_PASSWORD, confirm: 'DELETE' });

      const finalised = await finaliseDueNow();
      expect(finalised).toBe(1);

      // The institute, its admin and its students are gone.
      expect(
        (
          await createTestClient().post('/api/auth/login', {
            identifier: doomed.adminUsername,
            password: ADMIN_PASSWORD,
            role: 'INSTITUTE_ADMIN',
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await createTestClient().post('/api/auth/login', {
            identifier: doomedStudent.email,
            password: STUDENT_PASSWORD,
            role: 'STUDENT',
          })
        ).status,
      ).toBe(401);

      // Conversations belong to the institute, so they go with it.
      const channels = await db.queryOne<{ total: number }>(
        `SELECT count(*)::int AS total
           FROM announcement_channels c
           JOIN hiring_requests h ON h.id = c.request_id
          WHERE h.institute_id = $1`,
        [doomed.instituteId],
      );
      expect(channels?.total).toBe(0);

      // The unrelated institute is untouched.
      const survivorStudents = await survivor.client.get('/api/institute/students');
      expect(survivorStudents.body.items).toHaveLength(1);
      expect(survivorStudents.body.items[0].id).toBe(survivorStudent.studentId);

      // The recruiter keeps the request as read-only history.
      const detail = await recruiter.client.get(`/api/recruiter/requests/${requestId}`);
      expect(detail.body.request.instituteDeleted).toBe(true);
      expect(detail.body.request.instituteName).toBeNull();
    });
  });

  it('rejects an unauthenticated deletion request', async () => {
    const anonymous = createTestClient();
    const attempt = await anonymous.post('/api/settings/delete-account', {
      password: STUDENT_PASSWORD,
      confirm: 'DELETE',
    });
    expect(attempt.status).toBe(401);
  });
});
