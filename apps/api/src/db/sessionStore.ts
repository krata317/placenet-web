import session from 'express-session';
import type { SessionData } from 'express-session';
import { sessionRepository } from '../repositories/session.repository';

type Callback = (error: Error | null, session?: SessionData | null) => void;
type SimpleCallback = (error?: Error | null) => void;

export class Neo4jSessionStore extends session.Store {
  /**
   * @param ttlMs Fallback lifetime for a session saved without an explicit
   * `expiresAt` — for example the anonymous session that only carries a CSRF
   * token before the visitor signs in.
   */
  constructor(private readonly ttlMs: number) {
    super();
  }

  /**
   * The idle window is stored per session (`ttlMs`), so "Remember me" and a
   * normal sign-in can coexist. `expiresAt` is recomputed on every touch, which
   * is what makes the session slide instead of expiring a fixed time after
   * sign-in.
   */
  private ttlFor(data: SessionData): number {
    if (typeof data.ttlMs === 'number' && data.ttlMs > 0) return data.ttlMs;
    return this.ttlMs;
  }

  private resolveExpiry(data: SessionData): string {
    return new Date(Date.now() + this.ttlFor(data)).toISOString();
  }

  override get(sid: string, callback: Callback): void {
    sessionRepository
      .get(sid)
      .then((row) => {
        if (!row) {
          callback(null, null);
          return;
        }
        if (new Date(row.expiresAt).getTime() <= Date.now()) {
          sessionRepository.destroy(sid).catch(() => undefined);
          callback(null, null);
          return;
        }
        callback(null, JSON.parse(row.data) as SessionData);
      })
      .catch((error: unknown) => callback(error instanceof Error ? error : new Error(String(error))));
  }

  override set(sid: string, data: SessionData, callback?: SimpleCallback): void {
    const expiresAt = this.resolveExpiry(data);
    // Keep the copy inside the session in step with the row, so `requireAuth`
    // and the sign-in response read the same deadline the store enforces.
    data.expiresAt = expiresAt;
    sessionRepository
      .set(sid, JSON.stringify(data), expiresAt, data.userId ?? null)
      .then(() => callback?.(null))
      .catch((error: unknown) => callback?.(error instanceof Error ? error : new Error(String(error))));
  }

  override destroy(sid: string, callback?: SimpleCallback): void {
    sessionRepository
      .destroy(sid)
      .then(() => callback?.(null))
      .catch((error: unknown) => callback?.(error instanceof Error ? error : new Error(String(error))));
  }

  /** Called by express-session when a request did not otherwise change the session. */
  override touch(sid: string, data: SessionData, callback?: SimpleCallback): void {
    this.set(sid, data, callback);
  }
}
