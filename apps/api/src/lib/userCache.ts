import type { AuthUser, Role } from '@placenet/shared';

/**
 * A five-second cache of the resolved account. The session still identifies the
 * user and the tenant still comes from their own record, so this only removes
 * repeated reads of the same row inside one page load.
 *
 * Anything that changes an account's access — scheduling or cancelling a
 * deletion — calls `invalidateUser` so the change is never served stale.
 */
const TTL_MS = 5_000;
const cache = new Map<string, { user: AuthUser | null; expiresAt: number }>();

const keyFor = (role: Role, id: string): string => `${role}:${id}`;

/** `undefined` means a miss; `null` is a cached "no such account". */
export function getCachedUser(role: Role, id: string): AuthUser | null | undefined {
  const hit = cache.get(keyFor(role, id));
  if (!hit || hit.expiresAt <= Date.now()) return undefined;
  return hit.user;
}

export function setCachedUser(role: Role, id: string, user: AuthUser | null): void {
  if (cache.size > 5000) cache.clear();
  cache.set(keyFor(role, id), { user, expiresAt: Date.now() + TTL_MS });
}

export function invalidateUser(role: Role, id: string): void {
  cache.delete(keyFor(role, id));
}
