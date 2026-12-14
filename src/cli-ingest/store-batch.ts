import { inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { isLockNotAvailable } from '../db/errors.ts';
import { ingestFile, removedSession } from '../db/schema.ts';
import { LOCK_KEY } from '../db/locks.ts';
import { type Transaction, insertChunks } from '../db/transaction.ts';
import type { Batch, BatchCounts, BatchThread } from './batch.ts';
import type { OffsetMismatch } from './offsets-schema.ts';
import { type OlderParser, offsetMismatches, olderParser } from './offsets.ts';
import { forgetThreads } from './replace-thread.ts';
import { storedCodexKeys } from './codex-keys.ts';
import { type Sender, storeThreads, useSubAgentCwds } from './store-thread.ts';

export type { Sender } from './store-thread.ts';

export interface StoreOptions {
  lockWaitMs?: number;
  now?: () => Date;
}

export type StoreResult =
  | ({ status: 'stored' } & BatchCounts)
  | { status: 'busy' }
  | ({ status: 'too-old' } & OlderParser)
  | { status: 'mismatch'; mismatches: OffsetMismatch[] };

export const LOCK_WAIT_MS = 30_000;

class Busy extends Error {}

async function takeLock(tx: Transaction, waitMs: number): Promise<void> {
  await tx.execute(
    sql.raw(
      `set local lock_timeout = ${String(Math.max(1, Math.trunc(waitMs)))}`,
    ),
  );
  try {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
  } catch (error) {
    if (isLockNotAvailable(error)) throw new Busy();
    throw error;
  }
  await tx.execute(sql`set local lock_timeout to default`);
}

async function storeOffsets(
  tx: Transaction,
  threads: readonly BatchThread[],
  parserVersion: number,
  now: Date,
): Promise<void> {
  const resent = {
    readTo: sql`excluded.read_to`,
    readerState: sql`excluded.reader_state`,
    sessionId: sql`excluded.session_id`,
    updatedAt: sql`excluded.updated_at`,
  };
  for (const fromStart of [true, false]) {
    const rows = threads
      .filter((thread) => (thread.from === 0) === fromStart)
      .map((thread) => ({
        fileKey: thread.fileKey,
        parserVersion,
        readTo: thread.readTo,
        readerState: thread.readerState,
        sessionId: thread.sessionId,
        updatedAt: now,
      }));
    await insertChunks(rows, (chunk) =>
      tx
        .insert(ingestFile)
        .values(chunk)
        .onConflictDoUpdate({
          target: ingestFile.fileKey,
          set: fromStart
            ? { ...resent, parserVersion: sql`excluded.parser_version` }
            : resent,
        })
        .returning({ fileKey: ingestFile.fileKey }),
    );
  }
}

/** Cuts the threads, in order, into runs where no (session, sub-agent) pair comes twice, so each run can be stored at once. */
function runsOf(threads: readonly BatchThread[]): BatchThread[][] {
  const runs: BatchThread[][] = [];
  let run: BatchThread[] = [];
  let pairs = new Set<string>();
  for (const thread of threads) {
    const pair = JSON.stringify([thread.sessionId, thread.subAgentId]);
    if (pairs.has(pair)) {
      runs.push(run);
      run = [];
      pairs = new Set();
    }
    run.push(thread);
    pairs.add(pair);
  }
  if (run.length > 0) runs.push(run);
  return runs;
}

async function removedOf(
  tx: Transaction,
  threads: readonly BatchThread[],
): Promise<Set<string>> {
  const ids = [...new Set(threads.map((thread) => thread.sessionId))];
  if (ids.length === 0) return new Set();
  const rows = await tx
    .select({ id: removedSession.sessionId })
    .from(removedSession)
    .where(inArray(removedSession.sessionId, ids));
  return new Set(rows.map((row) => row.id));
}

export async function storeBatch(
  db: Database,
  batch: Batch,
  sender: Sender,
  { lockWaitMs = LOCK_WAIT_MS, now = () => new Date() }: StoreOptions = {},
): Promise<StoreResult> {
  try {
    return await db.transaction(async (tx): Promise<StoreResult> => {
      await takeLock(tx, lockWaitMs);
      const sessionIds = new Set<string>();
      let apiCalls = 0;
      const at = now();
      const removed = await removedOf(tx, batch.threads);
      const threads = batch.threads.filter(
        (thread) => !removed.has(thread.sessionId),
      );
      const older = await olderParser(tx, threads, batch.parserVersion);
      if (older !== undefined) return { status: 'too-old', ...older };
      const mismatches = await offsetMismatches(tx, threads);
      if (mismatches.length > 0) return { status: 'mismatch', mismatches };
      for (const run of runsOf(threads)) {
        for (const thread of run) sessionIds.add(thread.sessionId);
        const stored = await storedCodexKeys(tx, run);
        await forgetThreads(
          tx,
          run.filter((thread) => thread.from === 0),
        );
        apiCalls += await storeThreads(tx, run, sender, stored);
        await storeOffsets(tx, run, batch.parserVersion, at);
      }
      await useSubAgentCwds(tx, [...sessionIds]);
      return {
        status: 'stored',
        sessions: sessionIds.size,
        threads: threads.length,
        apiCalls,
      };
    });
  } catch (error) {
    if (error instanceof Busy) return { status: 'busy' };
    throw error;
  }
}
