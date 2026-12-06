/**
 * Row mapping helpers.
 *
 * PostgreSQL hands timestamps back as `Date` objects, while the API contract
 * (and every existing client) speaks ISO-8601 strings. These keep that
 * conversion in one place instead of sprinkling `toISOString()` through every
 * repository.
 */

export const iso = (value: Date | string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
};

export const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
