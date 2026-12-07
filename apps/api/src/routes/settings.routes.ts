import { Router } from 'express';
import { deleteAccountSchema, notificationPreferenceSchema, twoFactorToggleSchema } from '@placenet/shared';
import { accountRepository } from '../repositories/account.repository';
import { accountDeletionService } from '../services/accountDeletion.service';
import { asyncHandler, parseBody } from '../lib/validation';
import { currentUser, requireAuth } from '../middleware/auth';
import { verificationLimiter } from '../middleware/rateLimit';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { loginChallengeRepository } from '../repositories/loginChallenge.repository';
import { invalidateUser } from '../lib/userCache';
import { emailService } from '../services/email.service';
import { env } from '../config/env';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

/** Notification preference for the signed-in account (all three roles). */
settingsRouter.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const account = await accountRepository.findById(user.role, user.id);
    if (!account) throw notFound("We couldn't find that account.");
    res.json({ emailNotifications: account.emailNotifications });
  }),
);

settingsRouter.patch(
  '/notifications',
  asyncHandler(async (req, res) => {
    const body = parseBody(notificationPreferenceSchema, req.body);
    const user = currentUser(req);
    const updated = await accountRepository.setEmailNotifications(user.role, user.id, body.emailNotifications);
    if (!updated) throw notFound("We couldn't find that account.");
    res.json({ emailNotifications: body.emailNotifications });
  }),
);

/**
 * The email second factor. Only recruiters, institute administrators and the
 * platform administrator may use it, and it needs a working mail transport.
 */
settingsRouter.get(
  '/security',
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const account = await accountRepository.findById(user.role, user.id);
    if (!account) throw notFound("We couldn't find that account.");
    res.json({
      twoFactorEnabled: account.twoFactorEnabled,
      available: user.role !== 'STUDENT' && emailService.isConfigured(),
    });
  }),
);

settingsRouter.patch(
  '/security',
  asyncHandler(async (req, res) => {
    const body = parseBody(twoFactorToggleSchema, req.body);
    const user = currentUser(req);

    if (user.role === 'STUDENT') {
      throw forbidden('Two-factor authentication is not available for student accounts.');
    }
    if (body.enabled && !emailService.isConfigured()) {
      throw badRequest('This server cannot send email, so a code could never be delivered. Ask the platform administrator to configure mail first.');
    }

    const updated = await accountRepository.setTwoFactor(user.role, user.id, body.enabled);
    if (!updated) throw notFound("We couldn't find that account.");

    // Turning it off drops any code that is still waiting to be used.
    if (!body.enabled) await loginChallengeRepository.deleteForAccount(user.id);
    // The cached session copy carries the flag, so it has to be rebuilt.
    invalidateUser(user.role, user.id);

    res.json({ twoFactorEnabled: body.enabled, available: emailService.isConfigured() });
  }),
);

/**
 * Schedules the signed-in account for deletion.
 *
 * The account comes from the session — the body carries only the password and
 * the typed confirmation — so there is no id here that a caller could swap for
 * somebody else's. Rate limited because it verifies a password. Nothing is
 * removed yet: the account is hidden and signed out, and the owner has 14 days
 * to cancel by signing in again.
 */
settingsRouter.post(
  '/delete-account',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(deleteAccountSchema, req.body);
    const user = currentUser(req);

    const result = await accountDeletionService.scheduleOwnDeletion(user, body.password);

    // The service already removed every stored session for the account; this
    // clears the cookie in the caller's browser so nothing stale is left behind.
    await new Promise<void>((resolve) => {
      req.session.destroy(() => resolve());
    });
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    res.json(result);
  }),
);

/** Cancels a scheduled deletion. Only reachable after signing in again. */
settingsRouter.post(
  '/deletion/cancel',
  asyncHandler(async (req, res) => {
    await accountDeletionService.cancelOwnDeletion(currentUser(req));
    res.json({ ok: true });
  }),
);
