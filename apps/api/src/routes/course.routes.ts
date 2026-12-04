import { Router } from 'express';
import { courseService } from '../services/course.service';
import { asyncHandler } from '../lib/validation';
import { currentInstituteId, requireAuth } from '../middleware/auth';

export const courseRouter = Router();

courseRouter.use(requireAuth);

/**
 * The catalogue visible to a signed-in student. Always their own institute;
 * inactive courses are included so a profile that already picked one still
 * renders its name.
 */
courseRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const items = await courseService.listAll(currentInstituteId(req));
    res.json({ items });
  }),
);
