import { randomUUID } from 'node:crypto';

export const newId = (prefix: string): string => `${prefix}_${randomUUID()}`;

export const nowIso = (): string => new Date().toISOString();

/** Course names compare without case or repeated spacing, so "B.Tech  CSE" and "b.tech cse" collide. */
export const normalizeCourseKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
