import { eq, sql } from 'drizzle-orm';
import { gitHostIssue } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { MAX_BLOCKERS, type ReadBlockers } from './blockers.ts';

const CHUNK = 500;

async function storedRefs(
  tx: Transaction,
  remote: string,
): Promise<ReadonlySet<string>> {
  const rows = await tx
    .select({ ref: gitHostIssue.ref })
    .from(gitHostIssue)
    .where(eq(gitHostIssue.remote, remote));
  return new Set(rows.map((row) => row.ref));
}

async function blockerRows(
  tx: Transaction,
  remote: string,
  { blockedBy, storedOnly }: ReadBlockers,
): Promise<{ ref: string; blocked_by: string[] }[]> {
  const rows = [...blockedBy].map(([ref, refs]) => ({
    ref,
    blocked_by: refs,
  }));
  if (!storedOnly) return rows;
  const stored = await storedRefs(tx, remote);
  return rows.map(({ ref, blocked_by }) => ({
    ref,
    blocked_by: blocked_by
      .filter((blocker) => stored.has(blocker))
      .slice(0, MAX_BLOCKERS),
  }));
}

export async function saveBlockers(
  tx: Transaction,
  remote: string,
  blockers: ReadBlockers | null,
): Promise<void> {
  if (blockers === null) {
    await tx
      .update(gitHostIssue)
      .set({ blockedBy: [] })
      .where(eq(gitHostIssue.remote, remote));
    return;
  }
  const rows = await blockerRows(tx, remote, blockers);
  for (let index = 0; index < rows.length; index += CHUNK) {
    const chunk = rows.slice(index, index + CHUNK);
    await tx.execute(
      sql`update ${gitHostIssue} set blocked_by = v.blocked_by from jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) as v(ref text, blocked_by jsonb) where ${gitHostIssue.remote} = ${remote} and ${gitHostIssue.ref} = v.ref`,
    );
  }
}
