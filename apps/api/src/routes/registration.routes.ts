import { Router } from 'express';
import { z } from 'zod';
import {
  instituteRegisterStartSchema,
  otpVerifySchema,
  recruiterRegisterStartSchema,
  registrationRequestSchema,
  resendOtpSchema,
} from '@placenet/shared';
import { registrationService } from '../services/registration.service';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { registerLimiter, verificationLimiter } from '../middleware/rateLimit';
import { instituteRepository } from '../repositories/institute.repository';
import { searchInstitutions } from '../data/aishe';

export const registrationRouter = Router();

/**
 * Public institute search over the bundled AISHE directory. It powers the
 * picker on the registration form; results say whether the institute is
 * already on Placenet so the applicant is not sent down a dead end.
 */
registrationRouter.get(
  '/institutions/search',
  asyncHandler(async (req, res) => {
    const query = parseQuery(
      z.object({ q: z.string().trim().max(120).default(''), limit: z.coerce.number().int().min(1).max(20).default(20) }),
      req.query,
    );
    const matches = searchInstitutions(query.q, query.limit);
    const registered = await instituteRepository.registeredAisheCodes(matches.map((item) => item.aisheCode));
    res.json({
      items: matches.map((item) => ({ ...item, registered: registered.has(item.aisheCode) })),
    });
  }),
);

registrationRouter.post(
  '/institute/start',
  registerLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(instituteRegisterStartSchema, req.body);
    const result = await registrationService.startInstitute({
      aisheCode: body.aisheCode,
      email: body.email,
      password: body.password,
    });
    res.status(201).json(result);
  }),
);

registrationRouter.post(
  '/institute/verify',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(otpVerifySchema, req.body);
    res.json(await registrationService.verifyOtp(body));
  }),
);

registrationRouter.post(
  '/institute/resend',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(resendOtpSchema, req.body);
    res.json(await registrationService.resendOtp(body));
  }),
);

/** The request itself, sent with the token from the verified email step. */
registrationRouter.post(
  '/institute/request',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(registrationRequestSchema, req.body);
    res.status(201).json(await registrationService.submitRequest({ token: body.token, description: body.description ?? null }));
  }),
);

registrationRouter.post(
  '/recruiter/start',
  registerLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(recruiterRegisterStartSchema, req.body);
    const result = await registrationService.startRecruiter({
      companyName: body.companyName,
      website: body.website ?? null,
      email: body.email,
      password: body.password,
    });
    res.status(201).json(result);
  }),
);

registrationRouter.post(
  '/recruiter/verify',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(otpVerifySchema, req.body);
    res.json(await registrationService.verifyOtp(body));
  }),
);

registrationRouter.post(
  '/recruiter/resend',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(resendOtpSchema, req.body);
    res.json(await registrationService.resendOtp(body));
  }),
);

registrationRouter.post(
  '/recruiter/request',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(registrationRequestSchema, req.body);
    res.status(201).json(await registrationService.submitRequest({ token: body.token, description: body.description ?? null }));
  }),
);
