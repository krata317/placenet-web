import { Router } from 'express';
import { z } from 'zod';
import {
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
  skillCreateSchema,
  skillUpdateSchema,
} from '@placenet/shared';
import { instituteService } from '../services/institute.service';
import { instituteAdminService } from '../services/instituteAdmin.service';
import { onboardingService } from '../services/onboarding.service';
import { accountDeletionService } from '../services/accountDeletion.service';
import { requestService } from '../services/request.service';
import { shortlistService } from '../services/shortlist.service';
import { skillService } from '../services/skill.service';
import { courseService } from '../services/course.service';
import { banRepository } from '../repositories/ban.repository';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { toCsv, withBom } from '../lib/csv';
import { currentInstituteId, currentUser, requireAuth, requireRole } from '../middleware/auth';
import { verificationLimiter } from '../middleware/rateLimit';

const idParams = z.object({ id: z.string().min(1) });
const roleParams = z.object({ roleId: z.string().min(1) });

const requestQuery = z.object({
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'CHANGES_REQUESTED', 'REJECTED']).optional(),
  q: z.string().trim().max(120).default(''),
});

const candidateQuery = paginationSchema.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  q: z.string().trim().max(120).default(''),
  eligibleOnly: z
    .union([z.literal('true'), z.literal('false')])
    .optional()
    .transform((value) => value !== 'false'),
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

/**
 * Active skills of one institute. A recruiter needs this to build the criteria
 * for a request addressed to that institute; it exposes no private data.
 */
institutePublicRouter.get(
  '/:id/skills',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const items = await skillService.listActive(id);
    res.json({ items: items.map((skill) => ({ id: skill.id, name: skill.name, active: skill.active })) });
  }),
);

/** Active courses of one institute, for the same reason. */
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
    res.json(await instituteAdminService.stats(currentInstituteId(req)));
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

instituteRouter.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const query = parseQuery(requestQuery, req.query);
    const items = await instituteAdminService.listRequests(currentInstituteId(req), {
      status: query.status ?? null,
      q: query.q,
    });
    res.json({ items });
  }),
);

instituteRouter.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const request = await requestService.getForInstitute(id, currentInstituteId(req));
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

instituteRouter.get(
  '/roles/:roleId/candidates',
  asyncHandler(async (req, res) => {
    const { roleId } = parseBody(roleParams, req.params);
    const query = parseQuery(candidateQuery, req.query);
    res.json(
      await shortlistService.getCandidates(roleId, currentInstituteId(req), {
        eligibleOnly: query.eligibleOnly,
        q: query.q,
        page: query.page,
        pageSize: query.pageSize,
      }),
    );
  }),
);

instituteRouter.get(
  '/roles/:roleId/shortlist',
  asyncHandler(async (req, res) => {
    const { roleId } = parseBody(roleParams, req.params);
    const items = await shortlistService.getShortlist(roleId, currentInstituteId(req));
    res.json({ items });
  }),
);

instituteRouter.get(
  '/roles/:roleId/shortlist/export',
  asyncHandler(async (req, res) => {
    const { roleId } = parseBody(roleParams, req.params);
    const items = await shortlistService.getShortlist(roleId, currentInstituteId(req));

    const csv = toCsv(
      ['Registration no.', 'Full name', 'Email', 'Status', 'Shortlisted', 'Sent', 'Opened'],
      items.map((item) => [
        item.rollNumber,
        item.fullName,
        item.email,
        item.status,
        item.shortlistedAt?.slice(0, 10) ?? null,
        item.dispatchedAt?.slice(0, 10) ?? null,
        item.readAt?.slice(0, 10) ?? null,
      ]),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="shortlist.csv"');
    res.send(withBom(csv));
  }),
);

instituteRouter.put(
  '/roles/:roleId/shortlist',
  asyncHandler(async (req, res) => {
    const { roleId } = parseBody(roleParams, req.params);
    const body = parseBody(shortlistSchema, req.body);
    res.json(await shortlistService.saveShortlist(roleId, currentInstituteId(req), body.studentIds, currentUser(req).id));
  }),
);

instituteRouter.post(
  '/roles/:roleId/dispatch',
  asyncHandler(async (req, res) => {
    const { roleId } = parseBody(roleParams, req.params);
    const body = parseBody(dispatchSchema, req.body);
    const result = await shortlistService.dispatch({
      roleId,
      instituteId: currentInstituteId(req),
      studentIds: body.studentIds,
      adminId: currentUser(req).id,
      message: body.message ?? null,
    });
    res.status(201).json(result);
  }),
);

instituteRouter.get(
  '/dispatches',
  asyncHandler(async (req, res) => {
    res.json({ items: await instituteAdminService.listDispatches(currentInstituteId(req)) });
  }),
);

instituteRouter.get(
  '/skills',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    res.json({ items: await skillService.listForAdmin(currentInstituteId(req), query.q) });
  }),
);

instituteRouter.post(
  '/skills',
  asyncHandler(async (req, res) => {
    const body = parseBody(skillCreateSchema, req.body);
    res.status(201).json({ skill: await skillService.create(currentInstituteId(req), body.name) });
  }),
);

instituteRouter.patch(
  '/skills/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(skillUpdateSchema, req.body);
    res.json({ skill: await skillService.update(currentInstituteId(req), id, body) });
  }),
);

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
