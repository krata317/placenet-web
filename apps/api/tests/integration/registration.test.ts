import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createTestClient, uniqueEmail, ADMIN_PASSWORD } from '../helpers/client';
import { createAdminFixture, decideRegistration } from '../helpers/fixtures';
import { getOutbox, clearOutbox } from '../../src/email/mailer';
import { instituteRepository } from '../../src/repositories/institute.repository';
import { hashPassword } from '../../src/lib/password';
import { accountRepository } from '../../src/repositories/account.repository';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[registration.test] ${testDbSkipReason}`);
}

// Real codes from the bundled AISHE snapshot.
const AISHE_A = 'C-6560';

const AISHE_A_NAME = 'Zoological Survey of India';

const otpFromOutbox = (email: string): string => {
  const message = [...getOutbox()].reverse().find((entry) => entry.to === email && /verification code/i.test(entry.text));
  const otp = /(\d{6})/.exec(message?.text ?? '')?.[1];
  if (!otp) throw new Error(`No OTP email found for ${email}`);
  return otp;
};

/** Runs start → verify and returns the single-use request token. */
async function startAndVerifyInstitute(email: string, password: string, aisheCode = AISHE_A) {
  const client = createTestClient();
  const start = await client.post('/api/registrations/institute/start', { aisheCode, email, password });
  if (start.status !== 201) throw new Error(`start failed: ${JSON.stringify(start.body)}`);
  const verify = await client.post('/api/registrations/institute/verify', {
    pendingId: start.body.pendingId,
    code: otpFromOutbox(email),
  });
  if (verify.status !== 200) throw new Error(`verify failed: ${JSON.stringify(verify.body)}`);
  return { client, start, verify, token: verify.body.requestToken as string };
}

async function fileInstituteRequest(email: string, password: string, aisheCode = AISHE_A) {
  const { client, token } = await startAndVerifyInstitute(email, password, aisheCode);
  const submitted = await client.post('/api/registrations/institute/request', {
    token,
    description: 'We hire for the 2027 batch.',
  });
  if (submitted.status !== 201) throw new Error(`request failed: ${JSON.stringify(submitted.body)}`);
  return { client, requestId: submitted.body.requestId as string };
}

describeDb('institute and recruiter registration', () => {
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

  it('searches the official institute directory by name', async () => {
    const response = await createTestClient().get('/api/registrations/institutions/search?q=zoological');
    expect(response.status).toBe(200);
    const match = (response.body.items as { aisheCode: string; name: string; registered: boolean }[]).find(
      (item) => item.aisheCode === AISHE_A,
    );
    expect(match?.name).toBe(AISHE_A_NAME);
    expect(match?.registered).toBe(false);
  });

  it('marks an institute that already has an account in the search results', async () => {
    await instituteRepository.createWithAdmin(
      {
        aisheCode: AISHE_A,
        name: AISHE_A_NAME,
        state: 'Andaman and Nicobar Islands',
        district: 'Nicobars',
        website: null,
        contactEmail: null,
        contactPhone: null,
      },
      { email: uniqueEmail('existing'), passwordHash: await hashPassword('ExistingPass2026') },
    );

    const response = await createTestClient().get('/api/registrations/institutions/search?q=zoological');
    const match = (response.body.items as { aisheCode: string; registered: boolean }[]).find(
      (item) => item.aisheCode === AISHE_A,
    );
    expect(match?.registered).toBe(true);
  });

  it('rejects an institute that is not in the directory', async () => {
    const response = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: 'Z-999999',
      email: uniqueEmail('institute'),
      password: 'InstitutePass2026',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/choose your institute/i);
  });

  it('starts an institute registration and emails a six-digit code', async () => {
    const email = uniqueEmail('institute');
    const response = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });

    expect(response.status).toBe(201);
    expect(response.body.institution.name).toBe(AISHE_A_NAME);
    expect(response.body.pendingId).toBeTruthy();

    const message = getOutbox().find((entry) => entry.to === email);
    expect(message).toBeTruthy();
    expect(message?.subject).toMatch(/verification/i);
    expect(otpFromOutbox(email)).toMatch(/^\d{6}$/);
  });

  it('refuses to register an institute that is already on Placenet', async () => {
    await instituteRepository.createWithAdmin(
      {
        aisheCode: AISHE_A,
        name: AISHE_A_NAME,
        state: 'Andaman and Nicobar Islands',
        district: 'Nicobars',
        website: null,
        contactEmail: null,
        contactPhone: null,
      },
      { email: uniqueEmail('existing'), passwordHash: await hashPassword('ExistingPass2026') },
    );

    const response = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email: uniqueEmail('institute'),
      password: 'InstitutePass2026',
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/already on placenet/i);
  });

  it('rejects an incorrect code and counts the attempt', async () => {
    const email = uniqueEmail('institute');
    const start = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });

    const wrong = await createTestClient().post('/api/registrations/institute/verify', {
      pendingId: start.body.pendingId,
      code: '000000',
    });

    expect(wrong.status).toBe(400);
    expect(wrong.body.error.message).toMatch(/not correct/i);
  });

  it('files a request only after the email is verified, and the admin can see it', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');

    const list = await admin.client.get('/api/admin/requests?status=PENDING');
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      id: requestId,
      kind: 'INSTITUTE',
      instituteName: AISHE_A_NAME,
      email,
      status: 'PENDING',
    });

    // The request is not an account: signing in cannot work yet.
    const before = await createTestClient().post('/api/auth/login', {
      identifier: email,
      password: 'InstitutePass2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(before.status).toBe(409);
    expect(before.body.error.message).toMatch(/still waiting/i);
  });

  it('refuses to submit the request twice with the same token', async () => {
    const email = uniqueEmail('institute');
    const { token, client } = await startAndVerifyInstitute(email, 'InstitutePass2026');

    const first = await client.post('/api/registrations/institute/request', { token, description: null });
    expect(first.status).toBe(201);

    const second = await client.post('/api/registrations/institute/request', { token, description: null });
    expect(second.status).toBe(410);
  });

  it('creates the institute and administrator when the admin approves', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');

    const decision = await decideRegistration(admin, requestId, 'APPROVE', 'Welcome aboard.');
    expect(decision.status).toBe(200);
    expect(decision.body.request.status).toBe('APPROVED');

    const institute = await instituteRepository.findByAisheCode(AISHE_A);
    expect(institute).toBeTruthy();
    expect(institute?.name).toBe(AISHE_A_NAME);

    const login = await createTestClient().post('/api/auth/login', {
      identifier: email,
      password: 'InstitutePass2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(login.status).toBe(200);
    // Approved, but the first sign-in still has to finish setup.
    expect(login.body.user.needsSetup).toBe(true);
    expect(login.body.user.username).toBeUndefined();

    const account = await accountRepository.findById('INSTITUTE_ADMIN', login.body.user.id);
    expect(account?.onboardingCompletedAt).toBeNull();
  });

  it('emails the applicant the decision and the remarks', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');
    clearOutbox();

    await decideRegistration(admin, requestId, 'REJECT', 'Please use your official placement email.');

    const message = getOutbox().find((entry) => entry.to === email);
    expect(message?.subject).toMatch(/not approved/i);
    expect(message?.text).toContain('Please use your official placement email.');
  });

  it('lets a rejected applicant register again', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');
    await decideRegistration(admin, requestId, 'REJECT', 'Try again with more detail.');

    const retry = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });
    expect(retry.status).toBe(201);
  });

  it('runs the recruiter flow end to end and refuses a duplicate company', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('recruiter');
    const companyName = `Northwind Systems ${Date.now().toString(36)}`;
    const client = createTestClient();

    const start = await client.post('/api/registrations/recruiter/start', {
      companyName,
      website: 'https://northwind.example.com',
      email,
      password: 'RecruiterPass2026',
    });
    expect(start.status).toBe(201);

    const verify = await client.post('/api/registrations/recruiter/verify', {
      pendingId: start.body.pendingId,
      code: otpFromOutbox(email),
    });
    expect(verify.status).toBe(200);

    const submitted = await client.post('/api/registrations/recruiter/request', {
      token: verify.body.requestToken,
      description: 'We hire graduates for backend roles.',
    });
    expect(submitted.status).toBe(201);

    const decision = await decideRegistration(admin, submitted.body.requestId, 'APPROVE', null);
    expect(decision.status).toBe(200);

    const login = await createTestClient().post('/api/auth/login', {
      identifier: email,
      password: 'RecruiterPass2026',
      role: 'RECRUITER',
    });
    expect(login.status).toBe(200);
    expect(login.body.user.needsSetup).toBe(true);

    const duplicate = await createTestClient().post('/api/registrations/recruiter/start', {
      companyName: `  ${companyName.toUpperCase()}  `,
      website: 'https://northwind.example.com',
      email: uniqueEmail('recruiter'),
      password: 'RecruiterPass2026',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.message).toMatch(/already registered/i);
  });

  it('throttles repeated codes for the same pending registration', async () => {
    const email = uniqueEmail('institute');
    const client = createTestClient();
    const start = await client.post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });

    const resend = await client.post('/api/registrations/institute/resend', { pendingId: start.body.pendingId });
    expect(resend.status).toBe(429);
    expect(resend.body.error.message).toMatch(/wait/i);
  });

  it('refuses a second in-progress registration for the same institute', async () => {
    const email = uniqueEmail('institute');
    const first = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });
    expect(first.status).toBe(201);

    // A different person cannot silently take over the pending registration.
    const second = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email: uniqueEmail('someone-else'),
      password: 'InstitutePass2026',
    });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/in progress/i);

    // The original requester can restart their own attempt.
    const retry = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email,
      password: 'InstitutePass2026',
    });
    expect(retry.status).toBe(201);
  });

  it('rejects a second request for an institute that is already registered', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');
    await decideRegistration(admin, requestId, 'APPROVE', null);

    const second = await createTestClient().post('/api/registrations/institute/start', {
      aisheCode: AISHE_A,
      email: uniqueEmail('institute'),
      password: 'InstitutePass2026',
    });
    expect(second.status).toBe(409);
  });

  it('keeps the password chosen at registration for the first sign-in', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'MyOwnPass2026');
    await decideRegistration(admin, requestId, 'APPROVE', null);

    const wrong = await createTestClient().post('/api/auth/login', {
      identifier: email,
      password: ADMIN_PASSWORD,
      role: 'INSTITUTE_ADMIN',
    });
    expect(wrong.status).toBe(401);

    const right = await createTestClient().post('/api/auth/login', {
      identifier: email,
      password: 'MyOwnPass2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(right.status).toBe(200);
  });

  it('lets the institute choose its username and scoring system on the first sign-in', async () => {
    const admin = await createAdminFixture();
    const email = uniqueEmail('institute');
    const { requestId } = await fileInstituteRequest(email, 'InstitutePass2026');
    await decideRegistration(admin, requestId, 'APPROVE', null);

    const client = createTestClient();
    const login = await client.post('/api/auth/login', {
      identifier: email,
      password: 'InstitutePass2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(login.status).toBe(200);

    const username = `placement${Date.now().toString(36)}`;
    const setup = await client.post('/api/institute/setup', {
      fullName: 'Placement Administrator',
      username,
      contactPhone: null,
      website: null,
      scoreType: 'CGPA',
      scoreScale: 10,
      courses: [{ name: 'B.Tech Computer Science' }, { name: 'B.Com' }],
    });
    expect(setup.status).toBe(200);

    const me = await client.get('/api/auth/me');
    expect(me.body.user.needsSetup).toBe(false);
    expect(me.body.user.username).toBe(username);
    expect(me.body.user.institute.scoreType).toBe('CGPA');

    const settings = await client.get('/api/institute/settings');
    expect(settings.body.scoreType).toBe('CGPA');
    expect(settings.body.scoreScale).toBe(10);

    const courses = await client.get('/api/institute/courses');
    expect(courses.body.items).toHaveLength(2);

    // The username now works for signing in.
    const byUsername = await createTestClient().post('/api/auth/login', {
      identifier: username,
      password: 'InstitutePass2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(byUsername.status).toBe(200);

    // Setup runs once.
    const again = await client.post('/api/institute/setup', {
      fullName: 'Someone Else',
      username: `${username}x`,
      contactPhone: null,
      website: null,
      scoreType: 'PERCENTAGE',
      scoreScale: null,
      courses: [{ name: 'B.Sc Physics' }],
    });
    expect(again.status).toBe(409);
  });

  it('only lets the platform administrator see registration requests', async () => {
    const institute = await createTestClient().post('/api/auth/login', {
      identifier: 'nobody',
      password: 'Whatever2026',
      role: 'INSTITUTE_ADMIN',
    });
    expect(institute.status).toBe(401);

    const anonymous = await createTestClient().get('/api/admin/requests');
    expect(anonymous.status).toBe(401);
  });
});
