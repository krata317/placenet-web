import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createTestClient, STUDENT_PASSWORD } from '../helpers/client';
import {
  createInstituteFixture,
  createRecruiterFixture,
  createStudentFixture,
  submitOnboarding,
  uniqueRoll,
} from '../helpers/fixtures';
import { emptyCriteria } from '@placenet/shared';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[instituteAdmin.test] ${testDbSkipReason}`);
}

const rolePayload = () => ({
  title: 'Software Engineer',
  description: 'Build services',
  location: 'Bengaluru',
  employmentType: 'FULL_TIME',
  registrationUrl: 'https://example.test/apply',
  criteria: emptyCriteria(),
});

describeDb('institute administration', () => {
  beforeAll(async () => {
    await connectTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('corrects a registration number before approving', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    const patched = await institute.client.patch(`/api/institute/onboarding/${submitted.response.body.requestId}`, {
      rollNumber: 'CS/99/001',
    });
    expect(patched.status).toBe(200);

    const list = await institute.client.get('/api/institute/onboarding');
    expect(list.body.items[0].rollNumber).toBe('CS/99/001');

    // Approving then creates the account with the corrected number.
    const approved = await institute.client.post(
      `/api/institute/onboarding/${submitted.response.body.requestId}/decision`,
      { action: 'APPROVE' },
    );
    expect(approved.status).toBe(200);

    const students = await institute.client.get('/api/institute/students');
    expect(students.body.items[0].rollNumber).toBe('CS/99/001');
  });

  it('refuses a registration number another student already holds', async () => {
    const institute = await createInstituteFixture();
    const student = await createStudentFixture(institute);
    const submitted = await submitOnboarding(institute);

    const patched = await institute.client.patch(`/api/institute/onboarding/${submitted.response.body.requestId}`, {
      rollNumber: student.rollNumber,
    });

    expect(patched.status).toBe(409);
    expect(patched.body.error.message).toMatch(/already in use/i);
  });

  it('corrects a registration number on an active student', async () => {
    const institute = await createInstituteFixture();
    const student = await createStudentFixture(institute);

    const patched = await institute.client.patch(`/api/institute/students/${student.studentId}`, {
      rollNumber: 'CS/99/042',
    });
    expect(patched.status).toBe(200);

    const detail = await institute.client.get(`/api/institute/students/${student.studentId}`);
    expect(detail.body.profile.rollNumber).toBe('CS/99/042');
  });

  it('approves several requests in one call', async () => {
    const institute = await createInstituteFixture();
    const first = await submitOnboarding(institute);
    const second = await submitOnboarding(institute);

    const approved = await institute.client.post('/api/institute/onboarding/approve', {
      ids: [first.response.body.requestId, second.response.body.requestId],
    });

    expect(approved.status).toBe(200);
    expect(approved.body).toMatchObject({ approved: 2, failed: [] });

    const students = await institute.client.get('/api/institute/students');
    expect(students.body.total).toBe(2);
  });

  it('does not block an address when a rejection is not asked to block it', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    await institute.client.post(`/api/institute/onboarding/${submitted.response.body.requestId}/decision`, {
      action: 'REJECT',
    });

    const bans = await institute.client.get('/api/institute/banned-emails');
    expect(bans.body.items).toHaveLength(0);

    const again = await createTestClient().post('/api/auth/onboarding', {
      fullName: 'Asha Verma',
      rollNumber: uniqueRoll(),
      email: submitted.email,
      password: STUDENT_PASSWORD,
      gender: 'FEMALE',
      resumeUrl: 'https://example.com/resume.pdf',
      instituteId: institute.instituteId,
      studentCode: institute.studentCode,
    });
    expect(again.status).toBe(202);
  });

  it('reveals the current institute code to its administrator', async () => {
    const institute = await createInstituteFixture();

    const revealed = await institute.client.get('/api/institute/settings/student-code');
    expect(revealed.status).toBe(200);
    expect(revealed.body.code).toBe(institute.studentCode);
  });

  it('exports the student directory as CSV', async () => {
    const institute = await createInstituteFixture();
    const student = await createStudentFixture(institute, 'Asha Verma');

    const exported = await institute.client.get('/api/institute/students/export');

    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.text).toContain('Registration no.');
    expect(exported.text).toContain(student.rollNumber);
    expect(exported.text).toContain('Asha Verma');
  });

  it('exports a role shortlist as CSV', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const student = await createStudentFixture(institute, 'Asha Verma');

    const created = await recruiter.client.post('/api/recruiter/requests', {
      instituteId: institute.instituteId,
      title: 'Graduate hiring drive',
      assessmentInstructions: null,
      roles: [rolePayload()],
      submit: true,
    });
    const roleId = created.body.request.roles[0].id as string;
    await institute.client.post(`/api/institute/requests/${created.body.request.id}/review`, { action: 'APPROVE' });
    await institute.client.put(`/api/institute/roles/${roleId}/shortlist`, { studentIds: [student.studentId] });

    const exported = await institute.client.get(`/api/institute/roles/${roleId}/shortlist/export`);

    expect(exported.status).toBe(200);
    expect(exported.text).toContain('Registration no.');
    expect(exported.text).toContain(student.rollNumber);
  });

  it('refuses a bulk approval larger than the queue can show', async () => {
    const institute = await createInstituteFixture();
    const ids = Array.from({ length: 201 }, () => 'onb_x');

    const rejected = await institute.client.post('/api/institute/onboarding/approve', { ids });

    expect(rejected.status).toBe(400);
  });

  it('only lets the owning institute edit its own students', async () => {
    const northfield = await createInstituteFixture();
    const lakeside = await createInstituteFixture({ name: 'Lakeside Institute' });
    const student = await createStudentFixture(northfield);

    const attempt = await lakeside.client.patch(`/api/institute/students/${student.studentId}`, {
      rollNumber: 'CS/99/777',
    });
    expect(attempt.status).toBe(404);

    // The administrator's own password is what confirms a removal, so a wrong
    // one changes nothing.
    const wrongPassword = await northfield.client.post(
      `/api/institute/students/${student.studentId}/schedule-deletion`,
      { password: 'not-the-password', confirm: 'DELETE' },
    );
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.message).toMatch(/password/i);
  });
});
