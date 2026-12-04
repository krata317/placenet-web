import { instituteRepository } from '../../src/repositories/institute.repository';
import { recruiterRepository } from '../../src/repositories/recruiter.repository';
import { generateStudentCode } from '../../src/lib/tokens';
import { hashPassword } from '../../src/lib/password';
import { companyNameKey } from '@placenet/shared';
import { createTestClient, uniqueEmail, uniqueCompany, ADMIN_PASSWORD, RECRUITER_PASSWORD, STUDENT_PASSWORD, type TestClient } from './client';

let codeCounter = 0;

export interface InstituteFixture {
  instituteId: string;
  name: string;
  aisheCode: string;
  studentCode: string;
  adminEmail: string;
  adminUsername: string;
  client: TestClient;
}

/**
 * Creates an institute and its administrator directly (bypassing email) so the
 * tests can focus on the behaviour under test. The public registration flow is
 * covered separately in registration.test.ts.
 */
export async function createInstituteFixture(options: { name?: string } = {}): Promise<InstituteFixture> {
  codeCounter += 1;
  const name = options.name ?? `Northfield Institute of Technology ${codeCounter}`;
  const aisheCode = `T-${String(900000 + codeCounter)}`;
  const adminEmail = uniqueEmail('admin');
  const adminUsername = `admin${codeCounter}${Date.now().toString(36).slice(-4)}`;
  const studentCode = generateStudentCode();

  const created = await instituteRepository.createWithAdmin(
    {
      aisheCode,
      name,
      state: 'Karnataka',
      district: 'Bengaluru',
      website: null,
      contactEmail: adminEmail,
      contactPhone: null,
      studentCode,
    },
    { email: adminEmail, username: adminUsername, passwordHash: await hashPassword(ADMIN_PASSWORD), fullName: 'Placement Administrator' },
  );

  if (!created) throw new Error('Could not create the institute fixture');

  // Re-key now that the institute id exists (same as the real flow). The
  // repository hashes and encrypts the plaintext itself.
  await instituteRepository.setStudentCode(created.instituteId, studentCode);

  const client = createTestClient();
  const login = await client.post('/api/auth/login', {
    identifier: adminUsername,
    password: ADMIN_PASSWORD,
    role: 'INSTITUTE_ADMIN',
  });
  if (login.status !== 200) {
    throw new Error(`Institute admin login failed: ${JSON.stringify(login.body)}`);
  }

  return { instituteId: created.instituteId, name, aisheCode, studentCode, adminEmail, adminUsername, client };
}

export interface RecruiterFixture {
  recruiterId: string;
  companyName: string;
  email: string;
  username: string;
  client: TestClient;
}

/** Creates a recruiter account directly (no email) and signs it in. */
export async function createRecruiterFixture(options: { companyName?: string } = {}): Promise<RecruiterFixture> {
  const companyName = options.companyName ?? uniqueCompany('Northwind Systems');
  const email = uniqueEmail('recruiter');
  const username = `rec${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

  const created = await recruiterRepository.create({
    email,
    username,
    passwordHash: await hashPassword(RECRUITER_PASSWORD),
    companyName,
    companyNameKey: companyNameKey(companyName),
    website: null,
    contactPersonName: 'Ravi Menon',
    contactPhone: '9876543210',
    description: 'Product engineering company',
  });

  if (!created) throw new Error('Could not create the recruiter fixture');

  const client = createTestClient();
  const login = await client.post('/api/auth/login', {
    identifier: username,
    password: RECRUITER_PASSWORD,
    role: 'RECRUITER',
  });
  if (login.status !== 200) {
    throw new Error(`Recruiter login failed: ${JSON.stringify(login.body)}`);
  }

  return { recruiterId: created.recruiterId, companyName, email, username, client };
}

export interface StudentFixture {
  studentId: string;
  email: string;
  rollNumber: string;
  client: TestClient;
}

let rollCounter = 0;
export const uniqueRoll = (): string => `R${Date.now().toString(36).toUpperCase()}${String(++rollCounter).padStart(3, '0')}`;

/** Files a join request through the real HTTP flow. No account exists yet. */
export async function submitOnboarding(
  institute: InstituteFixture,
  options: { email?: string; fullName?: string; rollNumber?: string; password?: string; gender?: 'MALE' | 'FEMALE' } = {},
) {
  const email = options.email ?? uniqueEmail('student');
  const rollNumber = options.rollNumber ?? uniqueRoll();
  const client = createTestClient();
  const response = await client.post('/api/auth/onboarding', {
    fullName: options.fullName ?? 'Asha Verma',
    rollNumber,
    email,
    password: options.password ?? STUDENT_PASSWORD,
    gender: options.gender ?? 'FEMALE',
    resumeUrl: 'https://example.com/resume.pdf',
    instituteId: institute.instituteId,
    studentCode: institute.studentCode,
  });
  return { response, email, rollNumber, client };
}

/** The institute approves a request, which creates the account. */
export async function approveOnboarding(institute: InstituteFixture, requestId: string) {
  return institute.client.post(`/api/institute/onboarding/${requestId}/decision`, { action: 'APPROVE' });
}

/**
 * A student who has been approved and is signed in. This is the path every other
 * test needs, so it hides the two-step onboarding.
 */
export async function createStudentFixture(institute: InstituteFixture, fullName = 'Asha Verma'): Promise<StudentFixture> {
  const submitted = await submitOnboarding(institute, { fullName });
  if (submitted.response.status !== 202) {
    throw new Error(`Onboarding request failed: ${JSON.stringify(submitted.response.body)}`);
  }
  const approved = await approveOnboarding(institute, submitted.response.body.requestId);
  if (approved.status !== 200) {
    throw new Error(`Onboarding approval failed: ${JSON.stringify(approved.body)}`);
  }

  const client = createTestClient();
  const login = await client.post('/api/auth/login', {
    identifier: submitted.email,
    password: STUDENT_PASSWORD,
    role: 'STUDENT',
  });
  if (login.status !== 200) {
    throw new Error(`Student login failed: ${JSON.stringify(login.body)}`);
  }
  return { studentId: login.body.user.id, email: submitted.email, rollNumber: submitted.rollNumber, client };
}
