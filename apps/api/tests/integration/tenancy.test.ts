import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createInstituteFixture, createRecruiterFixture, createStudentFixture } from '../helpers/fixtures';
import { createTestClient } from '../helpers/client';
import { clearOutbox, getOutbox } from '../../src/email/mailer';
import { emptyCriteria } from '@placenet/shared';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[tenancy.test] ${testDbSkipReason}`);
}

const requestPayload = (overrides: Record<string, unknown> = {}) => ({
  title: 'Software Engineer',
  description: 'Build and maintain backend services.',
  location: null,
  employmentType: null,
  registrationUrl: 'https://recruiter.example.com/apply',
  assessmentInstructions: null,
  skillIds: [],
  criteria: { ...emptyCriteria(), ...overrides },
});

describeDb('institute isolation and ownership', () => {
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

  it('keeps student directories inside one institute', async () => {
    const northfield = await createInstituteFixture();
    const lakeside = await createInstituteFixture({ name: 'Lakeside Institute' });
    const insider = await createStudentFixture(northfield, 'Asha Verma');
    const outsider = await createStudentFixture(lakeside, 'Rohit Sharma');

    const list = await northfield.client.get('/api/institute/students');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].fullName).toBe('Asha Verma');

    const peek = await northfield.client.get(`/api/institute/students/${outsider.studentId}`);
    expect(peek.status).toBe(404);

    const stats = await northfield.client.get('/api/institute/stats');
    expect(stats.body.students).toBe(1);

    const own = await northfield.client.get(`/api/institute/students/${insider.studentId}`);
    expect(own.status).toBe(200);
  });

  it('keeps hiring requests inside the institute they were sent to', async () => {
    const northfield = await createInstituteFixture();
    const lakeside = await createInstituteFixture({ name: 'Lakeside Institute' });
    const recruiter = await createRecruiterFixture();

    const created = await recruiter.client.post('/api/recruiter/requests', {
      instituteId: lakeside.instituteId,
      ...requestPayload(),
      title: 'Lakeside only',
      submit: true,
    });
    const requestId = created.body.request.id as string;

    expect((await northfield.client.get('/api/institute/requests')).body.items).toHaveLength(0);
    expect((await northfield.client.get(`/api/institute/requests/${requestId}`)).status).toBe(404);
    expect((await northfield.client.get(`/api/institute/requests/${requestId}/shortlist`)).status).toBe(404);

    // The owning institute can read it.
    expect((await lakeside.client.get(`/api/institute/requests/${requestId}`)).status).toBe(200);
  });

  it('offers one global skill catalogue to every account', async () => {
    const northfield = await createInstituteFixture();
    const lakeside = await createInstituteFixture({ name: 'Lakeside Institute' });
    const recruiter = await createRecruiterFixture();

    const forNorthfield = await northfield.client.get('/api/skills');
    const forLakeside = await lakeside.client.get('/api/skills');
    const forRecruiter = await recruiter.client.get('/api/skills');

    expect(forNorthfield.status).toBe(200);
    expect(forLakeside.body.items).toEqual(forNorthfield.body.items);
    expect(forRecruiter.body.items).toEqual(forNorthfield.body.items);
  });

  it('only lets a recruiter see its own requests', async () => {
    const institute = await createInstituteFixture();
    const recruiterA = await createRecruiterFixture({ companyName: 'Alpha Systems' });
    const recruiterB = await createRecruiterFixture({ companyName: 'Beta Labs' });

    const created = await recruiterA.client.post('/api/recruiter/requests', {
      instituteId: institute.instituteId,
      ...requestPayload(),
      title: 'Alpha drive',
      submit: true,
    });
    const requestId = created.body.request.id as string;

    expect((await recruiterB.client.get('/api/recruiter/requests')).body.items).toHaveLength(0);
    expect((await recruiterB.client.get(`/api/recruiter/requests/${requestId}`)).status).toBe(404);

    const attempt = await recruiterB.client.put(`/api/recruiter/requests/${requestId}`, {
      ...requestPayload(),
      title: 'Hijacked',
    });
    expect(attempt.status).toBe(404);
  });

  it('exposes only the public identity of an institute', async () => {
    const institute = await createInstituteFixture();

    const list = await createTestClient().get('/api/institutes');
    expect(list.status).toBe(200);
    const entry = (list.body.items as Record<string, unknown>[]).find((item) => item.id === institute.instituteId);
    expect(entry).toBeTruthy();
    expect(Object.keys(entry ?? {}).sort()).toEqual(
      ['aisheCode', 'district', 'id', 'name', 'scoreScale', 'scoreType', 'state'].sort(),
    );

    const settings = await institute.client.get('/api/institute/settings');
    expect(settings.status).toBe(200);
    expect(settings.body.scoreType).toBe('PERCENTAGE');
    expect(settings.body).not.toHaveProperty('passwordHash');
  });

  it('stores the notification preference per account and applies it to optional email', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();

    const before = await recruiter.client.get('/api/settings/notifications');
    expect(before.body.emailNotifications).toBe(true);

    const updated = await recruiter.client.patch('/api/settings/notifications', { emailNotifications: false });
    expect(updated.status).toBe(200);
    expect((await recruiter.client.get('/api/settings/notifications')).body.emailNotifications).toBe(false);

    // The institute preference is untouched.
    expect((await institute.client.get('/api/settings/notifications')).body.emailNotifications).toBe(true);

    clearOutbox();
    await recruiter.client.post('/api/recruiter/requests', {
      instituteId: institute.instituteId,
      ...requestPayload(),
      title: 'No confirmation please',
      submit: true,
    });

    // The institute still gets its notification, the recruiter opted out of theirs.
    const toRecruiter = getOutbox().filter((message) => message.to === recruiter.email);
    expect(toRecruiter).toHaveLength(0);
    const toInstitute = getOutbox().filter((message) => message.to === institute.adminEmail);
    expect(toInstitute.length).toBeGreaterThan(0);
  });
});
