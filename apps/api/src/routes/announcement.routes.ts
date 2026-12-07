import { Router } from 'express';
import { z } from 'zod';
import { announcementSchema, closureActionSchema } from '@placenet/shared';
import { announcementService } from '../services/announcement.service';
import { asyncHandler, parseBody, parseQuery } from '../lib/validation';
import { currentUser, requireAuth } from '../middleware/auth';
import { announcementLimiter } from '../middleware/rateLimit';

const idParams = z.object({ id: z.string().min(1) });

/**
 * Announcements are shared by all three portals: the same channel is read by
 * the recruiter on one side and the placement cell on the other. Membership is
 * checked inside the service on every call, so this router only proves that
 * somebody is signed in.
 */
export const announcementRouter = Router();

announcementRouter.use(requireAuth);

/** Unread count across every conversation, for the shell badge. */
announcementRouter.get(
  '/unread',
  asyncHandler(async (req, res) => {
    res.json({ unread: await announcementService.unread(currentUser(req).id) });
  }),
);

announcementRouter.get(
  '/channels/:id',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const query = parseQuery(z.object({ before: z.string().datetime().optional() }), req.query);
    res.json(
      await announcementService.thread(
        id,
        { id: currentUser(req).id, role: currentUser(req).role },
        query.before ?? null,
      ),
    );
  }),
);

announcementRouter.post(
  '/channels/:id/messages',
  announcementLimiter,
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(announcementSchema, req.body);
    const message = await announcementService.post(id, { id: currentUser(req).id, role: currentUser(req).role }, body.body);
    res.status(201).json({ message });
  }),
);

/** Ask to close the request, or answer a request from the other side. */
announcementRouter.post(
  '/channels/:id/closure',
  asyncHandler(async (req, res) => {
    const { id } = parseBody(idParams, req.params);
    const body = parseBody(closureActionSchema, req.body);
    await announcementService.closure(id, { id: currentUser(req).id, role: currentUser(req).role }, body.action, body.note ?? null);
    res.json({ ok: true });
  }),
);
