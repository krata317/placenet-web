import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import type { AuthUser } from '@placenet/shared';
import {
  loginChallengeSchema,
  loginResendSchema,
  loginSchema,
  passwordResetCompleteSchema,
  passwordResetRequestSchema,
  studentOnboardingSchema,
} from '@placenet/shared';
import { authService } from '../services/auth.service';
import { asyncHandler, parseBody } from '../lib/validation';
import { loginLimiter, registerLimiter, verificationLimiter } from '../middleware/rateLimit';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';

const establishSession = async (req: Request, user: AuthUser, rememberMe = false): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
  // Only the identity and role are stored. The institute is re-resolved from the
  // database on every request by requireAuth, so a stale or tampered session
  // cannot point at another tenant.
  const ttlMs = rememberMe ? env.sessionRememberTtlMs : env.sessionTtlMs;
  req.session.userId = user.id;
  req.session.role = user.role;
  // The idle window for this session. The store refreshes the deadline on every
  // request, so this is how long the session may sit untouched — not a fixed
  // lifetime measured from sign-in.
  req.session.ttlMs = ttlMs;
  req.session.expiresAt = new Date(Date.now() + ttlMs).toISOString();
  req.session.cookie.maxAge = ttlMs;
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
};

export const authRouter = Router();

authRouter.get('/csrf', (req, res) => {
  res.json({ csrfToken: res.locals.csrfToken as string });
});

authRouter.post(
  '/onboarding',
  registerLimiter,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(studentOnboardingSchema, req.body);
    const result = await authService.submitOnboarding({
      fullName: body.fullName,
      rollNumber: body.rollNumber,
      email: body.email,
      password: body.password,
      instituteId: body.instituteId,
    });
    // No session: the account does not exist until the institute approves.
    res.status(202).json(result);
  }),
);

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const result = await authService.login({ identifier: body.identifier, password: body.password, role: body.role });

    // A two-factor account stops here: no session exists until the code lands.
    if (result.status === 'OTP_REQUIRED') {
      res.json({
        status: 'OTP_REQUIRED',
        challengeId: result.challengeId,
        email: result.email,
        expiresAt: result.expiresAt,
      });
      return;
    }

    await establishSession(req, result.user, body.rememberMe ?? false);
    res.json({
      status: 'OK',
      user: result.user,
      session: { expiresAt: req.session.expiresAt, rememberMe: body.rememberMe ?? false },
    });
  }),
);

/** The second step of a two-factor sign-in. */
authRouter.post(
  '/login/verify',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(loginChallengeSchema, req.body);
    const user = await authService.verifyLoginOtp(body.challengeId, body.code);
    await establishSession(req, user, body.rememberMe ?? false);
    res.json({
      status: 'OK',
      user,
      session: { expiresAt: req.session.expiresAt, rememberMe: body.rememberMe ?? false },
    });
  }),
);

/** A fresh code for the same challenge, subject to the resend cooldown. */
authRouter.post(
  '/login/resend',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(loginResendSchema, req.body);
    await authService.resendLoginOtp(body.challengeId);
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await new Promise<void>((resolve, reject) => {
      req.session.destroy((error) => (error ? reject(error) : resolve()));
    });
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: req.authUser });
  }),
);

/**
 * Always answers with the same message so the endpoint cannot be used to
 * discover which addresses have accounts.
 */
authRouter.post(
  '/password-reset/request',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(passwordResetRequestSchema, req.body);
    await authService.requestPasswordReset(body.email, body.role);
    res.json({
      ok: true,
      message: 'If that email belongs to an account, a password reset link is on its way.',
    });
  }),
);

authRouter.post(
  '/password-reset/complete',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(passwordResetCompleteSchema, req.body);
    await authService.completePasswordReset(body.token, body.password);
    res.json({ ok: true });
  }),
);

/** What the link points at: a normal account, or one scheduled for deletion. */
authRouter.get(
  '/password-reset/context',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    res.json(await authService.getResetContext(token));
  }),
);

/** Restores a scheduled account from its reset link, before the reset continues. */
authRouter.post(
  '/password-reset/restore',
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ token: z.string().min(1) }), req.body);
    await authService.restoreWithResetToken(body.token);
    res.json({ ok: true });
  }),
);
