import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../config/env';

/**
 * Reversible encryption for secrets that must be shown again later, such as an
 * institute's shared invite code. The key is derived from SESSION_SECRET, so a
 * database dump on its own cannot read the value.
 */
const key = createHash('sha256').update(`${env.SESSION_SECRET}:placenet:secret-box`).digest();

const SEPARATOR = '.';

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join(
    SEPARATOR,
  );
}

export function decryptSecret(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const [ivPart, tagPart, dataPart] = payload.split(SEPARATOR);
  if (!ivPart || !tagPart || !dataPart) return null;

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    // A rotated SESSION_SECRET makes old values unreadable; treat them as absent.
    return null;
  }
}
