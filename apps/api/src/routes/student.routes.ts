import { Router } from 'express';
import { z } from 'zod';
import {
  class10Schema,
  class12Schema,
  experienceSchema,
  profileUpdateSchema,
  skillSelectionSchema,
  ongoingSchema,
  minorSchema,
  studentSetupSchema,
} from '@placenet/shared';
import { studentService } from '../services/student.service';
import { requestService } from '../services/request.service';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { currentInstituteId, currentUser, requireAuth, requireRole } from '../middleware/auth';
import { badRequest } from '../lib/errors';

const educationLevelSchema = z.object({
  level: z.enum(['CLASS_10', 'CLASS_12', 'ONGOING', 'MINOR']),
});

const requestParamsSchema = z.object({ id: z.string().min(1) });

const groupQuery = z.object({
  group: z
    .union([z.literal('ACTIVE'), z.literal('CLOSED')])
    .optional()
    .transform((value) => value ?? null),
});

export const studentRouter = Router();

studentRouter.use(requireAuth, requireRole('STUDENT'));

studentRouter.get(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const profile = await studentService.getProfile(currentUser(req).id, currentInstituteId(req));
    res.json({ profile });
  }),
);

studentRouter.put(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const body = parseBody(profileUpdateSchema, req.body);
    const profile = await studentService.updateProfile(currentUser(req).id, currentInstituteId(req), {
      fullName: body.fullName,
      dateOfBirth: body.dateOfBirth ?? null,
      gender: body.gender,
      phone: body.phone ?? null,
      city: body.city ?? null,
      state: body.state ?? null,
      linkedin: body.linkedin ?? null,
      github: body.github ?? null,
      portfolio: body.portfolio ?? null,
      resumeUrl: body.resumeUrl,
    });
    res.json({ profile });
  }),
);

/** The one-time setup the app forces on the first sign-in after approval. */
studentRouter.post(
  '/me/setup',
  asyncHandler(async (req, res) => {
    const body = parseBody(studentSetupSchema, req.body);
    const profile = await studentService.completeSetup(currentUser(req).id, currentInstituteId(req), {
      gender: body.gender,
      resumeUrl: body.resumeUrl,
      courseId: body.courseId,
      minorCourseId: body.minorCourseId,
      class10: body.class10,
      class12: body.class12,
      course: body.course,
      minor: body.minor,
    });
    res.json({ profile });
  }),
);

studentRouter.put(
  '/me/education/:level',  asyncHandler(async (req, res) => {
    const { level } = parseBody(educationLevelSchema, req.params);
    const raw = req.body ?? {};

    let profile;
    if (level === 'CLASS_10') {
      profile = await studentService.upsertEducation(currentUser(req).id, currentInstituteId(req), level, parseBody(class10Schema, raw));
    } else if (level === 'CLASS_12') {
      profile = await studentService.upsertEducation(currentUser(req).id, currentInstituteId(req), level, parseBody(class12Schema, raw));
    } else if (level === 'ONGOING') {
      profile = await studentService.upsertEducation(currentUser(req).id, currentInstituteId(req), level, parseBody(ongoingSchema, raw));
    } else {
      profile = await studentService.upsertEducation(currentUser(req).id, currentInstituteId(req), level, parseBody(minorSchema, raw));
    }

    res.json({ profile });
  }),
);

studentRouter.delete(
  '/me/education/:level',
  asyncHandler(async (req, res) => {
    const { level } = parseBody(educationLevelSchema, req.params);
    if (level !== 'MINOR') {
      throw badRequest('Class 10, Class 12 and your course are required for placement eligibility. Update them instead of deleting.');
    }
    const profile = await studentService.deleteEducation(currentUser(req).id, currentInstituteId(req), level);
    res.json({ profile });
  }),
);

studentRouter.post(
  '/me/experiences',
  asyncHandler(async (req, res) => {
    const body = parseBody(experienceSchema, req.body);
    const profile = await studentService.addExperience(currentUser(req).id, currentInstituteId(req), body);
    res.status(201).json({ profile });
  }),
);

studentRouter.put(
  '/me/experiences/:id',
  asyncHandler(async (req, res) => {
    const body = parseBody(experienceSchema, req.body);
    const profile = await studentService.updateExperience(
      currentUser(req).id,
      currentInstituteId(req),
      req.params.id as string,
      body,
    );
    res.json({ profile });
  }),
);

studentRouter.delete(
  '/me/experiences/:id',
  asyncHandler(async (req, res) => {
    const profile = await studentService.deleteExperience(currentUser(req).id, currentInstituteId(req), req.params.id as string);
    res.json({ profile });
  }),
);

studentRouter.put(
  '/me/skills',
  asyncHandler(async (req, res) => {
    const body = parseBody(skillSelectionSchema, req.body);
    const profile = await studentService.setSkills(currentUser(req).id, currentInstituteId(req), body.skillIds);
    res.json({ profile });
  }),
);

studentRouter.get(
  '/me/dashboard',
  asyncHandler(async (req, res) => {
    const dashboard = await studentService.dashboard(currentUser(req).id, currentInstituteId(req));
    res.json(dashboard);
  }),
);

/** Every request this student was shortlisted for, active or closed. */
studentRouter.get(
  '/me/requests',
  asyncHandler(async (req, res) => {
    const query = parseQuery(groupQuery, req.query);
    res.json({ items: await studentService.requests(currentUser(req).id, currentInstituteId(req), query.group) });
  }),
);

studentRouter.get(
  '/me/requests/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(requestParamsSchema, req.params);
    const request = await requestService.getForStudent(id, currentUser(req).id, currentInstituteId(req));
    res.json({ request });
  }),
);
