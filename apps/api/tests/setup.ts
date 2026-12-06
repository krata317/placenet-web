/**
 * Global test setup for the API workspace.
 *
 * Unit tests never touch the database, but every module they import transitively
 * pulls in `config/env.ts`, which refuses to start without a complete
 * configuration. Setting safe placeholder values here keeps the unit suite
 * runnable on a clean checkout with no `.env` file.
 *
 * Integration tests opt in separately through `tests/helpers/db.ts` and are
 * skipped unless TEST_DATABASE_URL is provided.
 */

process.env.NODE_ENV = 'test';

process.env.SESSION_SECRET ??= 'test-only-session-secret-value-not-for-production-use';
process.env.SESSION_COOKIE_NAME ??= 'placenet.sid';
process.env.SESSION_TTL_MINUTES ??= '10';
process.env.COOKIE_SECURE ??= 'false';
process.env.TRUST_PROXY ??= 'false';
process.env.WEB_ORIGIN ??= 'http://localhost:5173';
process.env.PORT ??= '4000';

// Placeholders only. No connection is opened by unit tests, and integration
// tests point the pool at TEST_DATABASE_URL before connecting.
process.env.DATABASE_URL ??= 'postgres://placeholder:placeholder@127.0.0.1:5432/placeholder';
