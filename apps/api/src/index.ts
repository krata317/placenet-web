import { createApp } from './app';
import { env } from './config/env';
import { closePool, verifyConnectivity } from './db/pool';
import { sessionRepository } from './repositories/session.repository';
import { passwordResetRepository, registrationRepository } from './repositories/registration.repository';
import { onboardingRepository } from './repositories/onboarding.repository';
import { loginChallengeRepository } from './repositories/loginChallenge.repository';
import { onboardingService } from './services/onboarding.service';
import { accountDeletionService } from './services/accountDeletion.service';
import { adminService } from './services/admin.service';
import { ensurePlacenetAdmin } from './services/bootstrap.service';
import { pruneRateLimits } from './middleware/rateLimitStore';
import { announcementService } from './services/announcement.service';
import { logEmailConfiguration } from './email/mailer';
import { logger } from './lib/logger';

const PRUNE_INTERVAL_MS = 15 * 60 * 1000;
/** Abandoned registrations are kept this long before housekeeping removes them. */
const PENDING_REGISTRATION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** A reset link is useless this long after it expired. */
const PASSWORD_RESET_RETENTION_DAYS = 7;

async function main(): Promise<void> {
  logEmailConfiguration();

  const app = createApp();
  const server = app.listen(env.PORT, env.host, () => {
    logger.info(
      `Placenet API listening on http://${env.host}:${env.PORT} (${env.isProduction ? 'production' : env.NODE_ENV})`,
    );
  });

  // The database probe runs *after* the port is open and is not awaited. A slow
  // or unreachable database must never delay startup or block systemd: liveness
  // stays green, readiness reports 503, and the API recovers by itself when the
  // database comes back.
  void verifyConnectivity()
    .then(async () => {
      const target = new URL(env.DATABASE_URL);
      logger.info(`Connected to PostgreSQL at ${target.host} (database: ${target.pathname.replace(/^\//, '')})`);
      await ensurePlacenetAdmin();
    })
    .catch((error: unknown) =>
      logger.error(
        'PostgreSQL is unreachable. The API is running but /api/health/ready will report 503 until the database is available.',
        {
          host: (() => { try { return new URL(env.DATABASE_URL).host; } catch { return 'unknown'; } })(),
          reason: error instanceof Error ? error.message : String(error),
        },
      ),
    );

  // Without this, a port clash surfaces as an unhandled 'error' event and a
  // raw stack trace — the most common first-run problem after a stale process.
  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${env.PORT} is already in use. Stop the other process or change PORT in .env.`);
    } else {
      logger.error('The HTTP server could not start', { reason: error.message });
    }
    process.exit(1);
  });

  const pruneTimer = setInterval(() => {
    const now = new Date().toISOString();
    sessionRepository
      .pruneExpired(now)
      .catch((error: unknown) => logger.warn('Session cleanup failed', { reason: String(error) }));
    registrationRepository
      .deleteStale(new Date(Date.now() - PENDING_REGISTRATION_MAX_AGE_MS).toISOString())
      .catch((error: unknown) => logger.warn('Registration cleanup failed', { reason: String(error) }));
    pruneRateLimits(now).catch((error: unknown) =>
      logger.warn('Rate-limit cleanup failed', { reason: String(error) }),
    );
    // Unreviewed join requests close on their own; they are not rejections and
    // do not block the address.
    onboardingService
      .expireDue(now)
      .then((count) => {
        if (count > 0) logger.info(`Closed ${count} expired onboarding request(s)`);
      })
      .catch((error: unknown) => logger.warn('Onboarding expiry failed', { reason: String(error) }));
    // Only the newest few decisions of each institute are kept; the rest go.
    onboardingRepository
      .pruneDecidedAll()
      .then((count) => {
        if (count > 0) logger.info(`Removed ${count} old join request(s)`);
      })
      .catch((error: unknown) => logger.warn('Join request cleanup failed', { reason: String(error) }));
    // Applications nobody answered are rejected, which frees the address.
    adminService
      .expireDue()
      .then((count) => {
        if (count > 0) logger.info(`Closed ${count} unanswered registration request(s)`);
      })
      .catch((error: unknown) => logger.warn('Registration expiry failed', { reason: String(error) }));
    loginChallengeRepository
      .prune(now)
      .catch((error: unknown) => logger.warn('Sign-in challenge cleanup failed', { reason: String(error) }));
    passwordResetRepository
      .prune(new Date(Date.now() - PASSWORD_RESET_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString())
      .catch((error: unknown) => logger.warn('Password reset cleanup failed', { reason: String(error) }));
    // Closed conversations are deleted for good after the retention window.
    announcementService
      .purgeExpired()
      .then((count) => {
        if (count > 0) logger.info(`Removed ${count} expired conversation(s)`);
      })
      .catch((error: unknown) => logger.warn('Announcement retention cleanup failed', { reason: String(error) }));
    // Accounts whose grace period has passed become permanent tombstones.
    accountDeletionService
      .finaliseDue(now)
      .then((count) => {
        if (count > 0) logger.info(`Finalised ${count} scheduled deletion(s)`);
      })
      .catch((error: unknown) => logger.warn('Scheduled deletion finalisation failed', { reason: String(error) }));
  }, PRUNE_INTERVAL_MS);

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}, shutting down`);
    clearInterval(pruneTimer);
    server.close(() => {
      closePool()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  logger.error('API failed to start', { reason: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
