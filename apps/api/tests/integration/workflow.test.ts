import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { connectTestDatabase, disconnectTestDatabase, hasTestDb, resetDatabase, testDbSkipReason } from '../helpers/db';
import { createInstituteFixture, createRecruiterFixture, createStudentFixture } from '../helpers/fixtures';
import { clearOutbox, getOutbox } from '../../src/email/mailer';
import { announcementService } from '../../src/services/announcement.service';
import { db } from '../../src/db/pool';
import type { HiringRequest, ShortlistPage, StudentRequest } from '@placenet/shared';

const describeDb = hasTestDb ? describe : describe.skip;

if (!hasTestDb) {
  console.warn(`[workflow.test] ${testDbSkipReason}`);
}

const REGISTRATION_URL = 'https://example.test/apply';

const requestPayload = (overrides: Record<string, unknown> = {}) => ({
  title: 'Software Engineer',
  description: 'Build and maintain backend services.',
  location: 'Bengaluru',
  employmentType: 'FULL_TIME',
  registrationUrl: REGISTRATION_URL,
  assessmentInstructions: 'One online round.',
  skillIds: [] as string[],
  criteria: {
    minClass10Percentage: 60,
    minClass12Percentage: 60,
    courseScoreType: null,
    minCourseScore: 70,
    courseScoreScale: null,
    allowedCourseIds: [] as string[],
    graduationYears: [] as number[],
    maxActiveBacklogs: 1,
    femaleOnly: false,
  },
  ...overrides,
});

type Institute = Awaited<ReturnType<typeof createInstituteFixture>>;
type Student = Awaited<ReturnType<typeof createStudentFixture>>;

/** A student with a full academic record, ready to be evaluated. */
async function completeStudent(
  institute: Institute,
  options: { fullName?: string; gender?: 'MALE' | 'FEMALE'; score?: number; backlogs?: number; courseId: string },
): Promise<Student> {
  const student = await createStudentFixture(institute, options.fullName ?? 'Asha Verma');
  const setup = await student.client.post('/api/student/me/setup', {
    gender: options.gender ?? 'FEMALE',
    resumeUrl: 'https://example.test/resume.pdf',
    courseId: options.courseId,
    minorCourseId: null,
    class10: { board: 'CBSE', passingYear: 2020, scoreValue: 88 },
    class12: { board: 'CBSE', stream: 'Science', passingYear: 2022, scoreValue: 84 },
    course: { passingYear: 2026, scoreValue: options.score ?? 82, activeBacklogs: options.backlogs ?? 0 },
    minor: null,
  });
  if (setup.status !== 200) throw new Error(`Student setup failed: ${JSON.stringify(setup.body)}`);
  return student;
}

async function createCourse(institute: Institute, name = 'B.Tech Computer Science'): Promise<string> {
  const response = await institute.client.post('/api/institute/courses', { name });
  expect(response.status).toBe(201);
  return response.body.course.id as string;
}

async function submitRequest(
  recruiterClient: Awaited<ReturnType<typeof createRecruiterFixture>>['client'],
  instituteId: string,
  overrides: Record<string, unknown> = {},
): Promise<HiringRequest> {
  const response = await recruiterClient.post('/api/recruiter/requests', {
    instituteId,
    ...requestPayload(overrides),
    submit: true,
  });
  expect(response.status).toBe(201);
  return response.body.request as HiringRequest;
}

const channelOf = (request: HiringRequest, kind: 'RECRUITER_INSTITUTE' | 'INSTITUTE_STUDENTS') =>
  request.channels.find((channel) => channel.kind === kind) ?? null;

describeDb('hiring request pipeline', () => {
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

  it('sends a request, opens the recruiter conversation and emails both sides', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    await createCourse(institute);

    const request = await submitRequest(recruiter.client, institute.instituteId);

    expect(request.status).toBe('SUBMITTED');
    expect(request.skills).toEqual([]);

    const chat = channelOf(request, 'RECRUITER_INSTITUTE');
    expect(chat).not.toBeNull();

    const thread = await recruiter.client.get(`/api/announcements/channels/${chat?.id}`);
    expect(thread.status).toBe(200);
    expect(thread.body.messages[0].kind).toBe('SYSTEM');
    expect(thread.body.messages[0].body).toMatch(/sent this request/i);

    const recipients = getOutbox().map((message: { to: string }) => message.to);
    expect(recipients).toContain(institute.adminEmail);
    expect(recipients).toContain(recruiter.email);
  });

  it('keeps a draft private until it is submitted', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();

    const draft = await recruiter.client.post('/api/recruiter/requests', {
      instituteId: institute.instituteId,
      ...requestPayload(),
      submit: false,
    });
    expect(draft.status).toBe(201);
    expect(draft.body.request.status).toBe('DRAFT');

    const visible = await institute.client.get('/api/institute/requests');
    expect(visible.body.items).toHaveLength(0);
  });

  it('lets the institute request changes, and the recruiter resend', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);

    const changes = await institute.client.post(`/api/institute/requests/${request.id}/review`, {
      action: 'REQUEST_CHANGES',
      note: 'Please raise the Class 12 bar.',
    });
    expect(changes.status).toBe(200);
    expect(changes.body.request.status).toBe('CHANGES_REQUESTED');

    const list = await recruiter.client.get('/api/recruiter/requests?group=ACTIVE');
    expect(list.body.items[0].status).toBe('CHANGES_REQUESTED');
    expect(list.body.items[0].reviewNote).toMatch(/Class 12/);

    const edited = await recruiter.client.put(`/api/recruiter/requests/${request.id}`, {
      ...requestPayload({ criteria: { ...requestPayload().criteria, minClass12Percentage: 75 } }),
      submit: true,
    });
    expect(edited.status).toBe(200);
    expect(edited.body.request.status).toBe('SUBMITTED');
    expect(edited.body.request.criteria.minClass12Percentage).toBe(75);
  });

  it('requires a note when rejecting, and moves the request to closed', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);

    const rejected = await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'REJECT' });
    expect(rejected.status).toBe(400);

    const withNote = await institute.client.post(`/api/institute/requests/${request.id}/review`, {
      action: 'REJECT',
      note: 'We are not taking this profile this year.',
    });
    expect(withNote.status).toBe(200);
    expect(withNote.body.request.status).toBe('REJECTED');

    expect((await institute.client.get('/api/institute/requests?group=ACTIVE')).body.items).toHaveLength(0);
    expect((await institute.client.get('/api/institute/requests?group=CLOSED')).body.items).toHaveLength(1);
  });

  it('evaluates candidates on academics only, and honours female-only requests', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);

    const asha = await completeStudent(institute, { courseId, score: 82 });
    const rohit = await completeStudent(institute, { fullName: 'Rohit Sharma', gender: 'MALE', courseId, score: 90 });
    const low = await completeStudent(institute, { fullName: 'Neha Rao', courseId, score: 55 });

    const request = await submitRequest(recruiter.client, institute.instituteId, {
      criteria: { ...requestPayload().criteria, femaleOnly: true },
    });
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });

    const page = await institute.client.get(`/api/institute/requests/${request.id}/shortlist`);
    expect(page.status).toBe(200);
    const data = page.body as ShortlistPage;

    const byId = new Map(data.candidates.map((candidate) => [candidate.studentId, candidate]));
    expect(byId.get(asha.studentId)?.eligible).toBe(true);
    expect(byId.get(rohit.studentId)?.eligible).toBe(false);
    expect(byId.get(low.studentId)?.eligible).toBe(false);
    expect(byId.get(rohit.studentId)?.reasons.join(' ')).toMatch(/female applicants only/i);
  });

  it('dispatches a shortlist, opens the student conversation and shows the request to each student', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);
    const asha = await completeStudent(institute, { courseId });
    const rohit = await completeStudent(institute, { fullName: 'Rohit Sharma', courseId });

    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });

    const dispatched = await institute.client.post(`/api/institute/requests/${request.id}/shortlist/dispatch`, {
      studentIds: [asha.studentId, rohit.studentId],
      message: 'Interviews start on Monday.',
    });
    expect(dispatched.status).toBe(201);
    expect(dispatched.body.dispatched).toBe(2);

    const ashaRequests = await asha.client.get('/api/student/me/requests?group=ACTIVE');
    expect(ashaRequests.status).toBe(200);
    expect(ashaRequests.body.items).toHaveLength(1);

    const item = ashaRequests.body.items[0] as StudentRequest;
    expect(item.id).toBe(request.id);
    expect(item.skillMatch.percent).toBeNull();

    const chat = item.channels.find((channel) => channel.kind === 'INSTITUTE_STUDENTS');
    expect(chat).toBeTruthy();

    const thread = await asha.client.get(`/api/announcements/channels/${chat?.id}`);
    expect(thread.status).toBe(200);
    expect(thread.body.messages[0].body).toMatch(/shortlisted you/i);
    expect(thread.body.messages[0].body).toMatch(/Interviews start on Monday/);
    expect(thread.body.channel.canPost).toBe(false);

    const recruiterView = await recruiter.client.get(`/api/recruiter/requests/${request.id}`);
    const recruiterChat = channelOf(recruiterView.body.request, 'RECRUITER_INSTITUTE');
    const recruiterThread = await recruiter.client.get(`/api/announcements/channels/${recruiterChat?.id}`);
    expect(recruiterThread.body.messages.at(-1).body).toMatch(/dispatched a shortlist of 2/i);

    const outsider = await completeStudent(institute, { fullName: 'Kabir Singh', courseId });
    expect((await outsider.client.get('/api/student/me/requests?group=ACTIVE')).body.items).toHaveLength(0);
  });

  it('lets the institute write to students, and refuses a student reply', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);
    const asha = await completeStudent(institute, { courseId });

    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });
    await institute.client.post(`/api/institute/requests/${request.id}/shortlist/dispatch`, {
      studentIds: [asha.studentId],
      message: null,
    });

    const list = await institute.client.get('/api/institute/requests');
    const studentChat = channelOf(list.body.items[0], 'INSTITUTE_STUDENTS');
    expect(studentChat).toBeTruthy();

    const posted = await institute.client.post(`/api/announcements/channels/${studentChat?.id}/messages`, {
      body: 'Bring two copies of your resume.',
    });
    expect(posted.status).toBe(201);

    const ashaChat = (await asha.client.get('/api/student/me/requests?group=ACTIVE')).body.items[0].channels.find(
      (channel: { kind: string }) => channel.kind === 'INSTITUTE_STUDENTS',
    );
    const ashaThread = await asha.client.get(`/api/announcements/channels/${ashaChat.id}`);
    expect(ashaThread.body.messages.at(-1).body).toMatch(/two copies/);

    const reply = await asha.client.post(`/api/announcements/channels/${ashaChat.id}/messages`, { body: 'Thank you!' });
    expect(reply.status).toBe(403);
  });

  it('closes a request only when both sides agree', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);
    const asha = await completeStudent(institute, { courseId });

    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });
    await institute.client.post(`/api/institute/requests/${request.id}/shortlist/dispatch`, {
      studentIds: [asha.studentId],
      message: null,
    });

    const recruiterChat = channelOf(
      (await recruiter.client.get(`/api/recruiter/requests/${request.id}`)).body.request,
      'RECRUITER_INSTITUTE',
    );

    const asked = await recruiter.client.post(`/api/announcements/channels/${recruiterChat?.id}/closure`, {
      action: 'REQUEST',
      note: 'We have filled the role.',
    });
    expect(asked.status).toBe(200);

    expect((await recruiter.client.get(`/api/recruiter/requests/${request.id}`)).body.request.status).toBe('APPROVED');

    const approved = await institute.client.post(`/api/announcements/channels/${recruiterChat?.id}/closure`, {
      action: 'APPROVE',
    });
    expect(approved.status).toBe(200);

    const closed = await recruiter.client.get(`/api/recruiter/requests/${request.id}`);
    expect(closed.body.request.status).toBe('CLOSED');
    expect(closed.body.request.closedAt).toBeTruthy();

    const studentList = await asha.client.get('/api/student/me/requests?group=CLOSED');
    expect(studentList.body.items).toHaveLength(1);
    expect(studentList.body.items[0].channels[0].closedAt).toBeTruthy();
  });

  it('declining a closure keeps the request open', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });

    const chat = channelOf(
      (await recruiter.client.get(`/api/recruiter/requests/${request.id}`)).body.request,
      'RECRUITER_INSTITUTE',
    );
    await recruiter.client.post(`/api/announcements/channels/${chat?.id}/closure`, { action: 'REQUEST' });
    await institute.client.post(`/api/announcements/channels/${chat?.id}/closure`, { action: 'DECLINE' });

    const after = await recruiter.client.get(`/api/recruiter/requests/${request.id}`);
    expect(after.body.request.status).toBe('APPROVED');
    expect(after.body.request.closureRequestedBy).toBeNull();
  });

  it('deletes a conversation 90 days after it was closed', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });

    const chat = channelOf(
      (await recruiter.client.get(`/api/recruiter/requests/${request.id}`)).body.request,
      'RECRUITER_INSTITUTE',
    );
    await recruiter.client.post(`/api/announcements/channels/${chat?.id}/closure`, { action: 'REQUEST' });
    await institute.client.post(`/api/announcements/channels/${chat?.id}/closure`, { action: 'APPROVE' });

    expect(await announcementService.purgeExpired()).toBe(0);

    const longAgo = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000).toISOString();
    await db.execute('UPDATE announcement_channels SET closed_at = $1 WHERE request_id = $2', [longAgo, request.id]);

    expect(await announcementService.purgeExpired()).toBe(1);

    const after = await recruiter.client.get(`/api/recruiter/requests/${request.id}`);
    expect(after.status).toBe(200);
    expect(after.body.request.channels).toHaveLength(0);
  });

  it('keeps a conversation private to its members', async () => {
    const institute = await createInstituteFixture();
    const other = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);

    const chat = channelOf(request, 'RECRUITER_INSTITUTE');
    expect((await other.client.get(`/api/announcements/channels/${chat?.id}`)).status).toBe(404);
    expect(
      (await other.client.post(`/api/announcements/channels/${chat?.id}/messages`, { body: 'Hello' })).status,
    ).toBe(404);
  });

  it('counts unread messages and clears them when the conversation is opened', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const request = await submitRequest(recruiter.client, institute.instituteId);
    const chat = channelOf(request, 'RECRUITER_INSTITUTE');

    expect((await institute.client.get('/api/announcements/unread')).body.unread).toBe(1);

    await institute.client.get(`/api/announcements/channels/${chat?.id}`);
    expect((await institute.client.get('/api/announcements/unread')).body.unread).toBe(0);
  });

  it('re-checks eligibility at dispatch and refuses an ineligible student', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);
    await completeStudent(institute, { fullName: 'Zara Khan', courseId, score: 95 });
    await completeStudent(institute, { fullName: 'Low Score', courseId, score: 10 });

    const request = await submitRequest(recruiter.client, institute.instituteId);
    await institute.client.post(`/api/institute/requests/${request.id}/review`, { action: 'APPROVE' });

    const page = await institute.client.get(`/api/institute/requests/${request.id}/shortlist`);
    const eligible = (page.body as ShortlistPage).candidates.filter((candidate) => candidate.eligible);
    expect(eligible).toHaveLength(1);

    const ineligibleId = (page.body as ShortlistPage).candidates.find((candidate) => !candidate.eligible)?.studentId;
    const forced = await institute.client.post(`/api/institute/requests/${request.id}/shortlist/dispatch`, {
      studentIds: [ineligibleId],
      message: null,
    });
    expect(forced.status).toBe(409);
  });

  it('refuses a shortlist before the request is approved', async () => {
    const institute = await createInstituteFixture();
    const recruiter = await createRecruiterFixture();
    const courseId = await createCourse(institute);
    const asha = await completeStudent(institute, { courseId });
    const request = await submitRequest(recruiter.client, institute.instituteId);

    const response = await institute.client.post(`/api/institute/requests/${request.id}/shortlist/dispatch`, {
      studentIds: [asha.studentId],
      message: null,
    });
    expect(response.status).toBe(409);
  });
});
