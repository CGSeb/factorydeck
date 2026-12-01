import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { account, cliConnection, job, jobRun, runner } from '../db/schema.ts';
import type { Transaction } from '../ingest/store.ts';
import type { Heartbeat } from './heartbeat.ts';

export type HeartbeatResult =
  | { status: 'recorded'; runnerId: number }
  | { status: 'restarted-elsewhere' }
  | { status: 'connection-gone' };

export type RecordHeartbeat = (
  connectionId: number,
  heartbeat: Heartbeat,
) => Promise<HeartbeatResult>;

async function endOpenRuns(
  tx: Transaction,
  runnerId: number,
  name: string,
  at: Date,
): Promise<void> {
  const ended = await tx
    .update(jobRun)
    .set({ endedAt: at, outcome: 'lost' })
    .where(and(eq(jobRun.runnerId, runnerId), isNull(jobRun.endedAt)))
    .returning({ jobId: jobRun.jobId });
  if (ended.length === 0) return;
  const cancelledBy = sql`(select ${account.name} from ${account} where ${account.id} = ${job.cancelRequestedBy})`;
  await tx
    .update(job)
    .set({
      state: sql`case when ${job.cancelRequestedAt} is null then 'failed' else 'cancelled' end`,
      finishedAt: at,
      failure: sql`case
        when ${job.cancelRequestedAt} is null then ${`Runner ${name} was restarted`}
        when ${job.cancelReason} is not null then ${job.cancelReason}
        else coalesce('Cancelled by ' || ${cancelledBy}, 'Cancelled by a removed account')
      end`,
    })
    .where(
      and(
        inArray(
          job.id,
          ended.map((run) => run.jobId),
        ),
        inArray(job.state, ['queued', 'running']),
      ),
    );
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
      .select({ id: runner.id, name: runner.name, instance: runner.instance })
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
      return { status: 'recorded', runnerId: created.id };
    }
    if (stored.instance === instance) {
      await tx.update(runner).set(reported).where(eq(runner.id, stored.id));
      return { status: 'recorded', runnerId: stored.id };
    }
    if (!start) return { status: 'restarted-elsewhere' };
    await tx
      .update(runner)
      .set({ instance, startedAt: at, ...reported })
      .where(eq(runner.id, stored.id));
    await endOpenRuns(tx, stored.id, stored.name, at);
    return { status: 'recorded', runnerId: stored.id };
  });
}

export function runnerHeartbeats(
  db: Database,
  now: () => Date = () => new Date(),
): RecordHeartbeat {
  return (connectionId, heartbeat) =>
    record(db, connectionId, heartbeat, now());
}
