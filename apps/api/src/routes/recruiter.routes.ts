import { Router } from 'express';
import { z } from 'zod';
import { hiringRequestCreateSchema, hiringRequestUpdateSchema, recruiterProfileSchema, recruiterSetupSchema } from '@placenet/shared';
import { recruiterService } from '../services/recruiter.service';
import { completeRecruiterSetup } from '../services/setup.service';
import { requestService, type RequestBody } from '../services/request.service';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { currentUser, requireAuth, requireRole } from '../middleware/auth';

const idParams = z.object({ id: z.string().min(1) });

const groupQuery = z.object({
  group: z
    .union([z.literal('ACTIVE'), z.literal('CLOSED')])
    .optional()
    .transform((value) => value ?? null),
});

type CreateBody = z.infer<typeof hiringRequestCreateSchema>;
type UpdateBody = z.infer<typeof hiringRequestUpdateSchema>;

const toRequestBody = (body: CreateBody | UpdateBody): RequestBody => ({
  title: body.title,
  description: body.description,
  location: body.location ?? null,
  employmentType: body.employmentType ?? null,
  registrationUrl: body.registrationUrl,
  assessmentInstructions: body.assessmentInstructions ?? null,
  criteria: body.criteria,
  skillIds: body.skillIds,
});

export const recruiterRouter = Router();

recruiterRouter.use(requireAuth, requireRole('RECRUITER'));

recruiterRouter.get(
  '/profile',
  asyncHandler(async (req, res) => {
    res.json(await recruiterService.getProfile(currentUser(req).id));
  }),
);

/** The first sign-in: choose a username and optionally add contact details. */
recruiterRouter.post(
  '/setup',
  asyncHandler(async (req, res) => {
    const body = parseBody(recruiterSetupSchema, req.body);
    await completeRecruiterSetup(currentUser(req).id, {
      username: body.username,
      contactPersonName: body.contactPersonName ?? null,
      contactPhone: body.contactPhone ?? null,
      description: body.description ?? null,
    });
    res.json({ ok: true });
  }),
);

recruiterRouter.put(
  '/profile',
  asyncHandler(async (req, res) => {
    const body = parseBody(recruiterProfileSchema, req.body);
    const profile = await recruiterService.updateProfile(currentUser(req).id, {
      companyName: body.companyName,
      website: body.website ?? null,
      contactPersonName: body.contactPersonName,
      contactPhone: body.contactPhone,
      description: body.description ?? null,
    });
    res.json(profile);
  }),
);

recruiterRouter.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const query = parseQuery(groupQuery, req.query);
    const items = await requestService.listForRecruiter(currentUser(req).id, query.group);
    res.json({ items });
  }),
);

recruiterRouter.post(
  '/requests',
  asyncHandler(async (req, res) => {
    const body = parseBody(hiringRequestCreateSchema, req.body);
    const request = await requestService.create(
      currentUser(req).id,
      { ...toRequestBody(body), instituteId: body.instituteId },
      body.submit,
    );
    res.status(201).json({ request });
  }),
);

recruiterRouter.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const request = await requestService.getForRecruiter(id, currentUser(req).id);
    res.json({ request });
  }),
);

recruiterRouter.put(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(hiringRequestUpdateSchema, req.body);
    const recruiterId = currentUser(req).id;
    await requestService.update(recruiterId, id, toRequestBody(body));
    // "Submit for review" in the editor is one action: save the edits and then
    // submit them, so the button does what it says instead of only saving.
    const request = body.submit
      ? await requestService.submit(recruiterId, id)
      : await requestService.getForRecruiter(id, recruiterId);
    res.json({ request });
  }),
);

recruiterRouter.post(
  '/requests/:id/submit',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const request = await requestService.submit(currentUser(req).id, id);
    res.json({ request });
  }),
);

recruiterRouter.delete(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    await requestService.remove(currentUser(req).id, id);
    res.status(204).end();
  }),
);
