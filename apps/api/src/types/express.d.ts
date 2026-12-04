import type { AuthUser, Role } from '@placenet/shared';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    role?: Role;
    /**
     * How long the session may sit idle before it ends. Written once at
     * sign-in: `SESSION_TTL_MINUTES` normally, `SESSION_REMEMBER_DAYS` with
     * "Remember me". Every request pushes the expiry forward by this much, so
     * an active window stays signed in and an idle one ends on time.
     */
    ttlMs?: number;
    /** The current idle deadline, refreshed by the session store on each request. */
    expiresAt?: string;
  }
}

export {};
