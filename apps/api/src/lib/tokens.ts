import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';

/**
 * Secrets that are handed to a user (OTPs and link tokens) are never stored in
 * plaintext. Two different strategies are used:
 *
 *  - OTPs are short (6 digits), so they are keyed with a server-side secret.
 *    A database dump alone is not enough to brute-force them offline.
 *  - Link tokens are long and random, so a plain SHA-256 is already safe; the
 *    same helper keeps the storage format uniform.
 */

const pepper = `${env.SESSION_SECRET}:placenet`;

/** 6-digit numeric code, uniformly distributed. */
export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Ties the OTP hash to its pending registration so hashes are not reusable elsewhere. */
export function hashOtp(pendingId: string, otp: string): string {
  return createHmac('sha256', pepper).update(`otp:${pendingId}:${otp}`).digest('hex');
}

export function verifyOtpHash(pendingId: string, otp: string, expectedHash: string): boolean {
  return safeEqual(hashOtp(pendingId, otp), expectedHash);
}

/** 256 bits of entropy, URL-safe. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(`${pepper}:${token}`).digest('hex');
}

const CODE_ALPHABET = 'ABCDEFGHIJKLMNPQRSTUVWXYZ23456789';

/**
 * A readable random password for the one account that is created by the server
 * itself (the Placenet administrator). It is printed once and never stored in
 * plaintext.
 */
export function generatePassword(length = 20): string {
  const bytes = randomBytes(length);
  let password = '';
  for (let index = 0; index < length; index += 1) {
    password += CODE_ALPHABET[bytes[index]! % CODE_ALPHABET.length];
  }
  return password;
}

/** Constant-time comparison that tolerates different lengths. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    // Still burn a comparison so the timing does not leak the length.
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

export const msFromNow = (ms: number): string => new Date(Date.now() + ms).toISOString();

export const isExpired = (iso: string | null | undefined): boolean => {
  if (!iso) return true;
  return new Date(iso).getTime() <= Date.now();
};
