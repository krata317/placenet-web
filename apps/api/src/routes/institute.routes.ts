import { Router } from 'express';
import { z } from 'zod';
import {
  blacklistSchema,
  courseCreateSchema,
  courseUpdateSchema,
  dispatchSchema,
  instituteProfileSchema,
  instituteSetupSchema,
  onboardingDecisionSchema,
  paginationSchema,
  removeStudentSchema,
  reviewDecisionSchema,
  rollNumberUpdateSchema,
  shortlistSchema,
} from '@placenet/shared';
import { instituteService } from '../services/institute.service';
import { instituteAdminService } from '../services/instituteAdmin.service';
import { onboardingService } from '../services/onboarding.service';
import { accountDeletionService } from '../services/accountDeletion.service';
import { requestService } from '../services/request.service';
import { shortlistService } from '../services/shortlist.service';
import { courseService } from '../services/course.service';
import { banRepository } from '../repositories/ban.repository';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { toCsv, withBom } from '../lib/csv';
import { currentInstituteId, currentUser, requireAuth, requireRole } from '../middleware/auth';
import { verificationLimiter } from '../middleware/rateLimit';

const idParams = z.object({ id: z.string().min(1) });

const groupQuery = z.object({
  group: z
    .union([z.literal('ACTIVE'), z.literal('CLOSED')])
    .optional()
    .transform((value) => value ?? null),
  q: z.string().trim().max(120).default(''),
});

/** Public: the student registration form needs the list of registered institutes. */
export const institutePublicRouter = Router();

institutePublicRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    const items = await instituteService.listPublic(query.q);
    res.json({ items });
  }),
);

/** Active courses of one institute. A recruiter needs this to build the criteria. */
institutePublicRouter.get(
  '/:id/courses',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const items = await courseService.listActive(id);
    res.json({ items: items.map((course) => ({ id: course.id, name: course.name, active: course.active })) });
  }),
);

/** Everything below requires a signed-in institute administrator. */
export const instituteRouter = Router();

instituteRouter.use(requireAuth, requireRole('INSTITUTE_ADMIN'));

instituteRouter.get(
  '/stats',
  asyncHandler(async (req, res) => {
    res.json(await instituteAdminService.stats(currentInstituteId(req), currentUser(req).id));
  }),
);

instituteRouter.get(
  '/settings',
  asyncHandler(async (req, res) => {
    res.json(await instituteService.getSettings(currentInstituteId(req)));
  }),
);

/** The first sign-in: username, contact details, scoring system and courses. */
instituteRouter.post(
  '/setup',
  asyncHandler(async (req, res) => {
    const body = parseBody(instituteSetupSchema, req.body);
    await instituteService.completeSetup(currentInstituteId(req), currentUser(req).id, {
      fullName: body.fullName,
      username: body.username,
      contactPhone: body.contactPhone ?? null,
      website: body.website ?? null,
      scoreType: body.scoreType,
      scoreScale: body.scoreScale,
      courses: body.courses.map((course) => course.name),
    });
    res.json({ ok: true });
  }),
);

instituteRouter.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = parseBody(instituteProfileSchema, req.body);
    const settings = await instituteService.updateProfile(currentInstituteId(req), {
      website: body.website ?? null,
      contactEmail: body.contactEmail ?? null,
      contactPhone: body.contactPhone ?? null,
    });
    res.json(settings);
  }),
);

instituteRouter.get(
  '/students',
  asyncHandler(async (req, res) => {
    const query = parseQuery(paginationSchema.extend({ q: z.string().trim().max(120).default('') }), req.query);
    res.json(await instituteAdminService.listStudents(currentInstituteId(req), query));
  }),
);

/** Full directory as CSV, honouring the same search as the page. */
instituteRouter.get(
  '/students/export',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    const items = await instituteAdminService.exportStudents(currentInstituteId(req), query.q);

    const csv = toCsv(
      [
        'Registration no.',
        'Full name',
        'Email',
        'Course',
        'Graduation year',
        'Score',
        'Active backlogs',
        'Skills',
        'Joined',
        'Status',
      ],
      items.map((item) => [
        item.rollNumber,
        item.fullName,
        item.email,
        item.courseName,
        item.coursePassingYear,
        item.courseScoreType === 'CGPA'
          ? `${item.courseScoreValue ?? ''} / ${item.courseScoreScale ?? ''} CGPA`
          : item.courseScoreValue !== null
            ? `${item.courseScoreValue}%`
            : null,
        item.activeBacklogs,
        item.skillCount,
        item.createdAt.slice(0, 10),
        item.pendingDeletion ? 'Leaving' : 'Active',
      ]),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="students.csv"');
    res.send(withBom(csv));
  }),
);

instituteRouter.get(
  '/students/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    res.json(await instituteAdminService.getStudentDetail(currentInstituteId(req), id));
  }),
);

/** Corrects a registration number on an active student. */
instituteRouter.patch(
  '/students/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(rollNumberUpdateSchema, req.body);
    await instituteAdminService.updateStudentRollNumber(currentInstituteId(req), id, body.rollNumber);
    res.json({ ok: true });
  }),
);

/** The institute removes a student: password + DELETE, then a 14-day window. */
instituteRouter.post(
  '/students/:id/schedule-deletion',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(removeStudentSchema, req.body);
    const result = await accountDeletionService.removeStudent(currentUser(req), id, body.password);
    res.json(result);
  }),
);

/**
 * Bars a student from shortlists for a period, optionally emailing them. The
 * account stays usable: only eligibility is affected.
 */
instituteRouter.post(
  '/students/:id/blacklist',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(blacklistSchema, req.body);
    res.json(
      await instituteAdminService.blacklistStudent(currentInstituteId(req), id, currentUser(req).id, {
        days: body.days ?? null,
        until: body.until ?? null,
        notify: body.notify ?? false,
        reason: body.reason ?? null,
      }),
    );
  }),
);

/** Lifts a blacklist early. */
instituteRouter.delete(
  '/students/:id/blacklist',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    res.json(await instituteAdminService.liftBlacklist(currentInstituteId(req), id));
  }),
);

/** Cancels a student's scheduled removal. */
instituteRouter.post(
  '/students/:id/restore',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    await accountDeletionService.restoreStudent(currentUser(req), id);
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------------------
// Student onboarding requests
// ---------------------------------------------------------------------------

instituteRouter.get(
  '/onboarding',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    res.json({ items: await onboardingService.list(currentInstituteId(req), query.q) });
  }),
);

/** Forgets every decided join request. Only the latest few are ever kept. */
instituteRouter.delete(
  '/onboarding/history',
  asyncHandler(async (req, res) => {
    res.json({ removed: await onboardingService.clearHistory(currentInstituteId(req)) });
  }),
);

/** Approves several requests at once; each result is reported separately. */
instituteRouter.post(
  '/onboarding/approve',
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ ids: z.array(z.string().min(1)).min(1).max(200) }), req.body);
    res.json(await onboardingService.approveMany(currentUser(req).id, currentInstituteId(req), body.ids));
  }),
);

/** Corrects the number on a request before approving it. */
instituteRouter.patch(
  '/onboarding/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(rollNumberUpdateSchema, req.body);
    await onboardingService.updateRollNumber(currentInstituteId(req), id, body.rollNumber);
    res.json({ ok: true });
  }),
);

instituteRouter.post(
  '/onboarding/:id/decision',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(onboardingDecisionSchema, req.body);
    const result = await onboardingService.decide({
      adminId: currentUser(req).id,
      instituteId: currentInstituteId(req),
      requestId: id,
      action: body.action,
      note: body.note ?? null,
      block: body.block ?? false,
    });
    res.json(result);
  }),
);

// ---------------------------------------------------------------------------
// Blocked addresses
// ---------------------------------------------------------------------------

instituteRouter.get(
  '/banned-emails',
  asyncHandler(async (req, res) => {
    res.json({ items: await banRepository.list(currentInstituteId(req)) });
  }),
);

instituteRouter.delete(
  '/banned-emails/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    await banRepository.remove(currentInstituteId(req), id);
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Hiring requests: review, shortlist, dispatch
// ---------------------------------------------------------------------------

instituteRouter.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const query = parseQuery(groupQuery, req.query);
    const items = await instituteAdminService.listRequests(
      currentInstituteId(req),
      currentUser(req).id,
      query.group,
      query.q,
    );
    res.json({ items });
  }),
);

instituteRouter.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const request = await requestService.getForInstitute(id, currentInstituteId(req), currentUser(req).id);
    res.json({ request });
  }),
);

instituteRouter.post(
  '/requests/:id/review',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(reviewDecisionSchema, req.body);
    const request = await requestService.review(currentUser(req).id, currentInstituteId(req), id, body.action, body.note ?? null);
    res.json({ request });
  }),
);

/** The shortlist page: every student, evaluated on academics. */
instituteRouter.get(
  '/requests/:id/shortlist',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    res.json(await shortlistService.page(id, currentInstituteId(req)));
  }),
);

/** Saves the selection without sending anything. */
instituteRouter.put(
  '/requests/:id/shortlist',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(shortlistSchema, req.body);
    res.json(await shortlistService.save(id, currentInstituteId(req), body.studentIds, currentUser(req).id));
  }),
);

/** Sends the shortlist and opens the students' conversation. */
instituteRouter.post(
  '/requests/:id/shortlist/dispatch',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(dispatchSchema, req.body);
    const result = await shortlistService.dispatch({
      requestId: id,
      instituteId: currentInstituteId(req),
      studentIds: body.studentIds,
      adminId: currentUser(req).id,
      message: body.message ?? null,
    });
    res.status(201).json(result);
  }),
);

instituteRouter.get(
  '/requests/:id/shortlist/export',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const items = await shortlistService.entries(id, currentInstituteId(req));

    const csv = toCsv(
      ['Registration no.', 'Full name', 'Email', 'Status', 'Shortlisted', 'Sent'],
      items.map((item) => [
        item.rollNumber,
        item.fullName,
        item.email,
        item.status,
        item.shortlistedAt?.slice(0, 10) ?? null,
        item.dispatchedAt?.slice(0, 10) ?? null,
      ]),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="shortlist.csv"');
    res.send(withBom(csv));
  }),
);

// ---------------------------------------------------------------------------
// Courses (the institute's own catalogue)
// ---------------------------------------------------------------------------

instituteRouter.get(
  '/courses',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    res.json({ items: await courseService.listForAdmin(currentInstituteId(req), query.q) });
  }),
);

instituteRouter.post(
  '/courses',
  asyncHandler(async (req, res) => {
    const body = parseBody(courseCreateSchema, req.body);
    res.status(201).json({ course: await courseService.create(currentInstituteId(req), body.name) });
  }),
);

instituteRouter.patch(
  '/courses/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(courseUpdateSchema, req.body);
    res.json({ course: await courseService.update(currentInstituteId(req), id, body) });
  }),
);
