import { friction, frictionDetail } from '../db/schema.ts';
import { type Transaction, insertChunks } from '../db/transaction.ts';
import type { BatchThread } from './batch.ts';
import {
  type FrictionDetailColumns,
  frictionColumns,
  frictionDetailColumns,
} from './friction-schema.ts';

interface FrictionKey {
  sourcePath: string;
  recordUuid: string;
  kind: string;
  position: number;
}

interface StoredFriction extends FrictionKey {
  id: number;
}

function keyOf({
  sourcePath,
  recordUuid,
  kind,
  position,
}: FrictionKey): string {
  return JSON.stringify([sourcePath, recordUuid, kind, position]);
}

function firstDetails(
  threads: readonly BatchThread[],
): Map<string, FrictionDetailColumns | undefined> {
  const details = new Map<string, FrictionDetailColumns | undefined>();
  for (const thread of threads) {
    for (const item of thread.frictions) {
      const key = keyOf({
        sourcePath: thread.fileKey,
        recordUuid: item.recordId,
        kind: item.kind,
        position: item.position,
      });
      if (!details.has(key)) details.set(key, frictionDetailColumns(item));
    }
  }
  return details;
}

export async function storeFrictions(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<void> {
  const rows = threads.flatMap((thread) =>
    thread.frictions.map((item) => ({
      ...frictionColumns(item),
      sourcePath: thread.fileKey,
      sessionId: thread.sessionId,
      subAgentId: thread.subAgentId,
      agent: thread.agent,
    })),
  );
  const stored: StoredFriction[] = [];
  await insertChunks(rows, async (chunk) => {
    const inserted = await tx
      .insert(friction)
      .values(chunk)
      .onConflictDoNothing()
      .returning({
        id: friction.id,
        sourcePath: friction.sourcePath,
        recordUuid: friction.recordUuid,
        kind: friction.kind,
        position: friction.position,
      });
    stored.push(...inserted);
    return inserted;
  });
  const details = firstDetails(threads);
  const detailRows = stored.flatMap((row) => {
    const columns = details.get(keyOf(row));
    return columns === undefined ? [] : [{ frictionId: row.id, ...columns }];
  });
  await insertChunks(detailRows, (chunk) =>
    tx
      .insert(frictionDetail)
      .values(chunk)
      .returning({ id: frictionDetail.frictionId }),
  );
}
