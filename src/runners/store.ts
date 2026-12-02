import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { cliConnection, job, jobRun, runner } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import type { Heartbeat } from './heartbeat.ts';
import { endJobsOfLostRuns, leaseEnd } from './run-end.ts';

export interface RunOrders {
  cancel: number[];
  drop: number[];
}

export type HeartbeatResult =
  | ({ status: 'recorded'; runnerId: number } & RunOrders)
  | { status: 'restarted-elsewhere' }
  | { status: 'connection-gone' };

export type RecordHeartbeat = (
  connectionId: number,
  heartbeat: Heartbeat,
) => Promise<HeartbeatResult>;

async function endOpenRuns(
  tx: Transaction,
  runnerId: number,
  at: Date,
): Promise<void> {
  const ended = await tx
    .update(jobRun)
    .set({ endedAt: at, outcome: 'lost' })
    .where(and(eq(jobRun.runnerId, runnerId), isNull(jobRun.endedAt)))
    .returning({ jobId: jobRun.jobId, runnerName: jobRun.runnerName });
  await endJobsOfLostRuns(
    tx,
    ended,
    (name) => `Runner ${name} was restarted`,
    at,
  );
}

async function reportRuns(
  tx: Transaction,
  runnerId: number,
  listed: number[],
  at: Date,
): Promise<RunOrders> {
  const open = and(eq(jobRun.runnerId, runnerId), isNull(jobRun.endedAt));
  const kept =
    listed.length === 0
      ? []
      : await tx
          .update(jobRun)
          .set({ leaseExpiresAt: leaseEnd(at) })
          .where(and(open, inArray(jobRun.id, listed)))
          .returning({ id: jobRun.id });
  const keptIds = new Set(kept.map((run) => run.id));
  const cancelled = await tx
    .select({ id: jobRun.id })
    .from(jobRun)
    .innerJoin(job, eq(job.id, jobRun.jobId))
    .where(and(open, isNotNull(job.cancelRequestedAt)))
    .orderBy(asc(jobRun.id));
  return {
    cancel: cancelled.map((run) => run.id),
    drop: listed.filter((id) => !keptIds.has(id)).toSorted((a, b) => a - b),
  };
}

async function recorded(
  tx: Transaction,
  runnerId: number,
  runs: number[],
  at: Date,
): Promise<HeartbeatResult> {
  return {
    status: 'recorded',
    runnerId,
    ...(await reportRuns(tx, runnerId, runs, at)),
  };
}

async function record(
  db: Database,
  connectionId: number,
  heartbeat: Heartbeat,
  at: Date,
): Promise<HeartbeatResult> {
  return db.transaction(async (tx): Promise<HeartbeatResult> => {
    const [connection] = await tx
      .select({ machine: cliConnection.machine })
      .from(cliConnection)
      .where(eq(cliConnection.id, connectionId))
      .for('update');
    if (connection === undefined) return { status: 'connection-gone' };
    const { instance, start, version, agents, labels, slots } = heartbeat;
    const reported = { version, agents, labels, slots, lastSeenAt: at };
    const [stored] = await tx
      .select({ id: runner.id, instance: runner.instance })
      .from(runner)
      .where(eq(runner.connectionId, connectionId));
    if (stored === undefined) {
      const [created] = await tx
        .insert(runner)
        .values({
          connectionId,
          name: connection.machine,
          instance,
          startedAt: at,
          ...reported,
        })
        .returning({ id: runner.id });
      if (created === undefined) throw new Error('No runner created');
      return recorded(tx, created.id, heartbeat.runs, at);
    }
    if (stored.instance === instance) {
      await tx.update(runner).set(reported).where(eq(runner.id, stored.id));
      return recorded(tx, stored.id, heartbeat.runs, at);
    }
    if (!start) return { status: 'restarted-elsewhere' };
    await tx
      .update(runner)
      .set({ instance, startedAt: at, ...reported })
      .where(eq(runner.id, stored.id));
    await endOpenRuns(tx, stored.id, at);
    return recorded(tx, stored.id, heartbeat.runs, at);
  });
}

export function runnerHeartbeats(
  db: Database,
  now: () => Date = () => new Date(),
): RecordHeartbeat {
  return (connectionId, heartbeat) =>
    record(db, connectionId, heartbeat, now());
}
