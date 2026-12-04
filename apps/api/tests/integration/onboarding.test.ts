import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createTestClient, STUDENT_PASSWORD, uniqueEmail } from '../helpers/client';
import { approveOnboarding, createInstituteFixture, submitOnboarding, uniqueRoll } from '../helpers/fixtures';
import { onboardingService } from '../../src/services/onboarding.service';
import { writeQuery } from '../../src/db/neo4j';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[onboarding.test] ${testDbSkipReason}`);
}

describeDb('student onboarding requests', () => {
  beforeAll(async () => {
    await connectTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('lists a pending request for the institute that received it', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    const list = await institute.client.get('/api/institute/onboarding');
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      id: submitted.response.body.requestId,
      email: submitted.email,
      rollNumber: submitted.rollNumber,
      status: 'PENDING',
    });

    const stats = await institute.client.get('/api/institute/stats');
    expect(stats.body.pendingOnboarding).toBe(1);
  });

  it('creates the account on approval and lets the student sign in', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    const approved = await approveOnboarding(institute, submitted.response.body.requestId);
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');

    const studentClient = createTestClient();
    const login = await studentClient.post('/api/auth/login', {
      identifier: submitted.email,
      password: STUDENT_PASSWORD,
      role: 'STUDENT',
    });
    expect(login.status).toBe(200);

    const profile = await studentClient.get('/api/student/me/profile');
    expect(profile.status).toBe(200);
    expect(profile.body.profile.rollNumber).toBe(submitted.rollNumber);

    const list = await institute.client.get('/api/institute/students');
    expect(list.body.items[0]).toMatchObject({ rollNumber: submitted.rollNumber, pendingDeletion: false });
  });

  it('refuses a duplicate roll number inside one institute', async () => {
    const institute = await createInstituteFixture();
    const first = await submitOnboarding(institute);

    const duplicate = await createTestClient().post('/api/auth/onboarding', {
      fullName: 'Second Student',
      rollNumber: first.rollNumber,
      email: uniqueEmail('student'),
      password: STUDENT_PASSWORD,
      gender: 'FEMALE',
      resumeUrl: 'https://example.com/resume.pdf',
      instituteId: institute.instituteId,
      studentCode: institute.studentCode,
    });

    expect(duplicate.status).toBe(409);
  });

  it('rejects a request and blocks the address for that institute', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    const rejected = await institute.client.post(
      `/api/institute/onboarding/${submitted.response.body.requestId}/decision`,
      { action: 'REJECT', block: true },
    );
    expect(rejected.status).toBe(200);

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
    expect(again.status).toBe(403);
    expect(again.body.error.message).toMatch(/cannot be used/i);

    const bans = await institute.client.get('/api/institute/banned-emails');
    expect(bans.body.items).toHaveLength(1);
    expect(bans.body.items[0].email).toBe(submitted.email);
  });

  it('lets the institute unblock an address', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);
    await institute.client.post(`/api/institute/onboarding/${submitted.response.body.requestId}/decision`, {
      action: 'REJECT',
      block: true,
    });

    const bans = await institute.client.get('/api/institute/banned-emails');
    const unban = await institute.client.delete(`/api/institute/banned-emails/${bans.body.items[0].id}`);
    expect(unban.status).toBe(204);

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

  it('expires an unreviewed request without blocking the address', async () => {
    const institute = await createInstituteFixture();
    const submitted = await submitOnboarding(institute);

    await writeQuery('MATCH (r:OnboardingRequest {id: $id}) SET r.expiresAt = $past', {
      id: submitted.response.body.requestId,
      past: new Date(Date.now() - 1000).toISOString(),
    });

    const closed = await onboardingService.expireDue(new Date().toISOString());
    expect(closed).toBe(1);

    const list = await institute.client.get('/api/institute/onboarding');
    expect(list.body.items[0].status).toBe('EXPIRED');

    // Not a rejection: the student may apply again.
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

  it('does not let another institute decide a request', async () => {
    const northfield = await createInstituteFixture();
    const lakeside = await createInstituteFixture({ name: 'Lakeside Institute' });
    const submitted = await submitOnboarding(northfield);

    const attempt = await lakeside.client.post(
      `/api/institute/onboarding/${submitted.response.body.requestId}/decision`,
      { action: 'APPROVE' },
    );
    expect(attempt.status).toBe(404);
  });
});
