import { Router } from 'express';
import { z } from 'zod';
import { registrationDecisionSchema } from '@placenet/shared';
import { adminService } from '../services/admin.service';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { currentUser, requireAuth, requireRole } from '../middleware/auth';

const idParams = z.object({ id: z.string().min(1) });

const requestQuery = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  kind: z.enum(['INSTITUTE', 'RECRUITER']).optional(),
});

/** Everything here is for the single Placenet administrator account. */
export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('PLACENET_ADMIN'));

adminRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    res.json(await adminService.stats());
  }),
);

adminRouter.get(
  '/institutes',
  asyncHandler(async (_req, res) => {
    res.json({ items: await adminService.listInstitutes() });
  }),
);

adminRouter.get(
  '/recruiters',
  asyncHandler(async (_req, res) => {
    res.json({ items: await adminService.listRecruiters() });
  }),
);

adminRouter.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const query = parseQuery(requestQuery, req.query);
    res.json({ items: await adminService.listRequests({ status: query.status ?? null, kind: query.kind ?? null }) });
  }),
);

/** Forgets every decided application. Only the latest few are ever kept. */
adminRouter.delete(
  '/requests/history',
  asyncHandler(async (_req, res) => {
    res.json({ removed: await adminService.clearHistory() });
  }),
);

adminRouter.post(
  '/requests/:id/decision',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(registrationDecisionSchema, req.body);
    const request = await adminService.decide(currentUser(req).id, id, body.action, body.remarks ?? null);
    res.json({ request });
  }),
);
