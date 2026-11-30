import { readOne, readQuery, writeQuery } from '../db/neo4j';
import { newId, nowIso } from '../lib/ids';
import type { BannedEmail } from '@placenet/shared';

/**
 * An address an institute has refused. Only a deliberate rejection creates one;
 * a request that simply expires does not, so an unreviewed student is not
 * locked out of their own institute.
 */
export const banRepository = {
  async add(instituteId: string, email: string, emailKey: string, reason: string | null): Promise<void> {
    const now = nowIso();
    await writeQuery(
      `MERGE (b:EmailBan {instituteId: $instituteId, emailKey: $emailKey})
       ON CREATE SET b.id = $id, b.email = $email, b.createdAt = $now
       SET b.reason = $reason, b.updatedAt = $now`,
      { instituteId, email, emailKey, reason, id: newId('ban'), now },
    );
  },

  async remove(instituteId: string, id: string): Promise<boolean> {
    const rows = await writeQuery<{ removed: number }>(
      'MATCH (b:EmailBan {id: $id, instituteId: $instituteId}) DETACH DELETE b RETURN count(*) AS removed',
      { id, instituteId },
    );
    return (rows[0]?.removed ?? 0) > 0;
  },

  async list(instituteId: string): Promise<BannedEmail[]> {
    const rows = await readQuery<{ ban: BannedEmail }>(
      `MATCH (b:EmailBan {instituteId: $instituteId})
       RETURN b { .id, .email, .reason, .createdAt } AS ban
       ORDER BY b.createdAt DESC
       LIMIT 200`,
      { instituteId },
    );
    return rows.map((row) => row.ban);
  },

  async isBanned(instituteId: string, emailKey: string): Promise<boolean> {
    const row = await readOne<{ total: number }>(
      'MATCH (b:EmailBan {instituteId: $instituteId, emailKey: $emailKey}) RETURN count(b) AS total',
      { instituteId, emailKey },
    );
    return (row?.total ?? 0) > 0;
  },
};
