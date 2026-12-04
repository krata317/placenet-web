import { randomUUID } from 'node:crypto';

export const newId = (prefix: string): string => `${prefix}_${randomUUID()}`;

export const nowIso = (): string => new Date().toISOString();

export const normalizeSkillKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Course names compare the same way skill names do: trimmed, collapsed, lower-cased. */
export const normalizeCourseKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
