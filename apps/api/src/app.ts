import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import { env } from './config/env';
import { PgSessionStore } from './db/sessionStore';
import { ensureCsrfToken, verifyCsrf } from './middleware/csrf';
import { errorHandler, notFoundHandler } from './middleware/error';
import { authRouter } from './routes/auth.routes';
import { registrationRouter } from './routes/registration.routes';
import { studentRouter } from './routes/student.routes';
import { recruiterRouter } from './routes/recruiter.routes';
import { instituteRouter, institutePublicRouter } from './routes/institute.routes';
import { adminRouter } from './routes/admin.routes';
import { skillRouter } from './routes/skill.routes';
import { announcementRouter } from './routes/announcement.routes';
import { courseRouter } from './routes/course.routes';
import { settingsRouter } from './routes/settings.routes';
import { verifyConnectivity } from './db/pool';

export function createApp() {
  const app = express();

  if (env.TRUST_PROXY) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');

  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );

  app.use(express.json({ limit: '256kb' }));

  /**
   * Health endpoints are registered *before* the session middleware on
   * purpose: if PostgreSQL is unreachable the session store cannot answer, and a
   * probe must still be able to learn that the API is alive but not ready.
   */
  app.get('/api/health/live', (_req, res) => {
    res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
  });

  const readiness: express.RequestHandler = async (_req, res) => {
    try {
      await verifyConnectivity();
      res.json({ status: 'ok', database: 'up', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down', time: new Date().toISOString() });
    }
  };

  app.get('/api/health', readiness);
  app.get('/api/health/ready', readiness);

  app.use(cookieParser());

  app.use(
    session({
      name: env.SESSION_COOKIE_NAME,
      secret: env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      // Sliding expiry: every response re-sends the cookie with a fresh
      // deadline and the store pushes the row's expiry forward. An active
      // window therefore stays signed in; an idle one ends after the window
      // chosen at sign-in (SESSION_TTL_MINUTES, or SESSION_REMEMBER_DAYS).
      rolling: true,
      store: new PgSessionStore(env.sessionTtlMs),
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        maxAge: env.sessionTtlMs,
        path: '/',
      },
    }),
  );

  app.use(ensureCsrfToken);
  app.use(verifyCsrf);

  app.use('/api/auth', authRouter);
  app.use('/api/registrations', registrationRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/institutes', institutePublicRouter);
  app.use('/api/institute', instituteRouter);
  app.use('/api/student', studentRouter);
  app.use('/api/recruiter', recruiterRouter);
  app.use('/api/skills', skillRouter);
  app.use('/api/announcements', announcementRouter);
  app.use('/api/courses', courseRouter);
  app.use('/api/settings', settingsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
