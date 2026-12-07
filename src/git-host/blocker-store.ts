import { eq, sql } from 'drizzle-orm';
import { gitHostIssue } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import { numberReferences, referenceOf } from '../issues/reference.ts';
import type { Blockers } from './blockers.ts';

const CHUNK = 500;

export async function saveBlockers(
  tx: Transaction,
  remote: string,
  blockers: Blockers | null,
): Promise<void> {
  if (blockers === null) {
    await tx
      .update(gitHostIssue)
      .set({ blockedBy: [] })
      .where(eq(gitHostIssue.remote, remote));
    return;
  }
  const rows = [...blockers].map(([number, blockedBy]) => ({
    ref: referenceOf(number),
    blocked_by: numberReferences(blockedBy),
  }));
  for (let index = 0; index < rows.length; index += CHUNK) {
    const chunk = rows.slice(index, index + CHUNK);
    await tx.execute(
      sql`update ${gitHostIssue} set blocked_by = v.blocked_by from jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) as v(ref text, blocked_by jsonb) where ${gitHostIssue.remote} = ${remote} and ${gitHostIssue.ref} = v.ref`,
    );
  }
}
