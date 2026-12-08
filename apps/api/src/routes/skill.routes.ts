import { Router } from 'express';
import { z } from 'zod';
import { searchSkills } from '@placenet/shared';
import { asyncHandler, parseQuery } from '../lib/validation';
import { requireAuth } from '../middleware/auth';

export const skillRouter = Router();

skillRouter.use(requireAuth);

/**
 * The platform's skill catalogue. Students pick their own skills from it and
 * recruiters pick what a request asks for; it is the same list for everyone and
 * it ships with the code, so this endpoint only reads it.
 * `q` filters by name so the picker can search without downloading all 200.
 */
skillRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    res.json({ items: searchSkills(query.q) });
  }),
);
