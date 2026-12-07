import { Router } from 'express';
import { z } from 'zod';
import { skillRepository } from '../repositories/skill.repository';
import { asyncHandler, parseQuery } from '../lib/validation';
import { requireAuth } from '../middleware/auth';

export const skillRouter = Router();

skillRouter.use(requireAuth);

/**
 * The global skill catalogue. Students pick their own skills from it and
 * recruiters pick what a request asks for; it is the same list for everyone.
 * `q` filters by name so the picker can search without loading all 200 rows.
 */
skillRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseQuery(z.object({ q: z.string().trim().max(120).default('') }), req.query);
    res.json({ items: await skillRepository.list(query.q) });
  }),
);
