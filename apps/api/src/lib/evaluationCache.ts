import type { EvaluationStudentRow } from '../repositories/student.repository';

/**
 * A short-lived, per-institute copy of the data eligibility is computed from.
 * Paging through candidates, opening a second role, or re-checking a shortlist
 * reuses one read instead of pulling every student again. Every write that can
 * change a student's profile clears the entry, so the window is only a safety
 * net rather than the invalidation mechanism.
 */
const TTL_MS = 60_000;

const entries = new Map<string, { rows: EvaluationStudentRow[]; expiresAt: number }>();

export async function getEvaluationRows(
  instituteId: string,
  load: () => Promise<EvaluationStudentRow[]>,
): Promise<EvaluationStudentRow[]> {
  const now = Date.now();
  const hit = entries.get(instituteId);
  if (hit && hit.expiresAt > now) return hit.rows;

  const rows = await load();
  entries.set(instituteId, { rows, expiresAt: now + TTL_MS });
  return rows;
}

export function invalidateEvaluation(instituteId: string): void {
  entries.delete(instituteId);
}
