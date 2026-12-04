import { and, eq, isNull, lte, notExists, sql } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import {
  account,
  cliConnection,
  jobRun,
  runner,
  runnerToken,
} from '../db/schema.ts';
import { runnerAlive } from './runner-owner.ts';
import {
  ONLINE_SECONDS,
  type RunnerItem,
  type RunnerRemoval,
} from './types.ts';

const ONLINE_MS = ONLINE_SECONDS * 1000;
const REMOVE_ATTEMPTS = 3;

export interface RunnerSource {
  list: () => Promise<RunnerItem[]>;
  remove: (id: number) => Promise<RunnerRemoval>;
}

const openRuns = sql<number>`(select count(*)::int from ${jobRun} where ${jobRun.runnerId} = ${runner.id} and ${jobRun.endedAt} is null)`;

function byPageOrder(left: RunnerItem, right: RunnerItem): number {
  if (left.online !== right.online) return left.online ? -1 : 1;
  const leftName = left.name.toLowerCase();
  const rightName = right.name.toLowerCase();
  if (leftName !== rightName) return leftName < rightName ? -1 : 1;
  return left.id - right.id;
}

async function list(db: Database, at: Date): Promise<RunnerItem[]> {
  const rows = await db
    .select({
      id: runner.id,
      name: runner.name,
      accountId: account.id,
      accountName: account.name,
      tokenId: runnerToken.id,
      tokenName: runnerToken.name,
      lastSeenAt: runner.lastSeenAt,
      agents: runner.agents,
      labels: runner.labels,
      slots: runner.slots,
      busy: openRuns,
      version: runner.version,
    })
    .from(runner)
    .leftJoin(cliConnection, eq(cliConnection.id, runner.connectionId))
    .leftJoin(runnerToken, eq(runnerToken.id, runner.tokenId))
    .innerJoin(
      account,
      eq(
        account.id,
        sql`coalesce(${cliConnection.accountId}, ${runnerToken.createdBy})`,
      ),
    )
    .where(runnerAlive(at));
  return rows
    .map(
      ({ accountId, accountName, tokenId, tokenName, lastSeenAt, ...row }) => ({
        ...row,
        account: { id: accountId, name: accountName },
        runnerToken:
          tokenId === null || tokenName === null
            ? null
            : { id: tokenId, name: tokenName },
        online: at.getTime() - lastSeenAt.getTime() < ONLINE_MS,
        lastSeenAt: lastSeenAt.toISOString(),
      }),
    )
    .sort(byPageOrder);
}

async function deleteIdle(
  db: Database,
  id: number,
  at: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: runner.id })
      .from(runner)
      .where(eq(runner.id, id))
      .for('update');
    const deleted = await tx
      .delete(runner)
      .where(
        and(
          eq(runner.id, id),
          lte(runner.lastSeenAt, new Date(at.getTime() - ONLINE_MS)),
          notExists(
            tx
              .select({ id: jobRun.id })
              .from(jobRun)
              .where(and(eq(jobRun.runnerId, id), isNull(jobRun.endedAt))),
          ),
          runnerAlive(at),
        ),
      )
      .returning({ id: runner.id });
    return deleted.length > 0;
  });
}

async function refusalOf(
  db: Database,
  id: number,
  at: Date,
): Promise<RunnerRemoval | undefined> {
  const [found] = await db
    .select({
      name: runner.name,
      lastSeenAt: runner.lastSeenAt,
      busy: openRuns,
    })
    .from(runner)
    .where(and(eq(runner.id, id), runnerAlive(at)));
  if (found === undefined) return { status: 'not-found' };
  if (at.getTime() - found.lastSeenAt.getTime() < ONLINE_MS) {
    return { status: 'online', name: found.name };
  }
  if (found.busy > 0) return { status: 'busy', name: found.name };
  return undefined;
}

async function remove(
  db: Database,
  id: number,
  at: Date,
): Promise<RunnerRemoval> {
  let refusal: RunnerRemoval | undefined;
  for (
    let attempt = 0;
    attempt < REMOVE_ATTEMPTS && refusal === undefined;
    attempt += 1
  ) {
    if (await deleteIdle(db, id, at)) return { status: 'removed' };
    refusal = await refusalOf(db, id, at);
  }
  return refusal ?? { status: 'not-found' };
}

export function runnerList(
  db: Database,
  now: () => Date = () => new Date(),
): RunnerSource {
  return {
    list: () => list(db, now()),
    remove: (id) => remove(db, id, now()),
  };
}
