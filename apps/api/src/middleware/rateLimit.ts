import rateLimit from 'express-rate-limit';
import type { Store } from 'express-rate-limit';
import { env } from '../config/env';
import { PgRateLimitStore } from './rateLimitStore';

const rateLimitResponse = (message: string) => ({
  error: { code: 'RATE_LIMITED', message },
});

export interface LimiterOptions {
  /** Maximum number of requests allowed inside the window. */
  limit?: number;
  /** Skip the limiter entirely (used so the automated suite does not trip real counters). */
  skip?: boolean;
  /** Where the counters live. Defaults to the library's in-memory store. */
  store?: Store;
}

const windowMs = 15 * 60 * 1000;
const registerWindowMs = 60 * 60 * 1000;

/**
 * Factory so the limiter behaviour can be exercised by tests without weakening
 * the defaults used by the running application.
 */
export const createLoginLimiter = (options: LimiterOptions = {}) =>
  rateLimit({
    windowMs,
    limit: options.limit ?? 100,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => options.skip ?? false,
    ...(options.store ? { store: options.store } : {}),
    handler: (_req, res) => {
      res.status(429).json(rateLimitResponse('Too many sign-in attempts. Wait a few minutes and try again.'));
    },
  });

export const createRegisterLimiter = (options: LimiterOptions = {}) =>
  rateLimit({
    windowMs: registerWindowMs,
    limit: options.limit ?? 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => options.skip ?? false,
    ...(options.store ? { store: options.store } : {}),
    handler: (_req, res) => {
      res.status(429).json(rateLimitResponse('Too many accounts created from this address. Try again later.'));
    },
  });

/** Verification codes and reset tokens are guesses at a secret, so they get a tighter window. */
export const createVerificationLimiter = (options: LimiterOptions = {}) =>
  rateLimit({
    windowMs,
    limit: options.limit ?? 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => options.skip ?? false,
    ...(options.store ? { store: options.store } : {}),
    handler: (_req, res) => {
      res.status(429).json(rateLimitResponse('Too many verification attempts. Wait a few minutes and try again.'));
    },
  });

// The automated suite performs many sign-ins from a single address, so the
// counters are skipped under NODE_ENV=test. The limiter itself is still covered
// by a dedicated test that builds its own instance through the factory above.
// Each limiter gets its own prefix so login and registration counters never mix.
export const loginLimiter = createLoginLimiter({ skip: env.isTest, store: new PgRateLimitStore('login') });
export const registerLimiter = createRegisterLimiter({ skip: env.isTest, store: new PgRateLimitStore('register') });
export const verificationLimiter = createVerificationLimiter({
  skip: env.isTest,
  store: new PgRateLimitStore('verify'),
});

/**
 * Chat messages are cheap to send and easy to flood, so they get their own
 * window. A person writing to a placement cell will never come close to it.
 */
export const createAnnouncementLimiter = (options: LimiterOptions = {}) =>
  rateLimit({
    windowMs: 60 * 1000,
    limit: options.limit ?? 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => options.skip ?? false,
    ...(options.store ? { store: options.store } : {}),
    handler: (_req, res) => {
      res.status(429).json(rateLimitResponse('You are sending messages too quickly. Wait a moment and try again.'));
    },
  });

export const announcementLimiter = createAnnouncementLimiter({
  skip: env.isTest,
  store: new PgRateLimitStore('announcement'),
});
