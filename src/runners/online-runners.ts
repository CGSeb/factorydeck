import { and, gt } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { runner } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { runnerSelections } from './projects-store.ts';
import { runnerAlive } from './runner-owner.ts';
import { ONLINE_SECONDS } from './types.ts';
import type { OnlineRunner } from './waiting-for.ts';

export async function onlineRunners(
  db: Database | Transaction,
  at: Date,
): Promise<OnlineRunner[]> {
  const rows = await db
    .select({
      id: runner.id,
      agents: runner.agents,
      labels: runner.labels,
      trackers: runner.trackers,
      tokenId: runner.tokenId,
      ownProjects: runner.ownProjects,
    })
    .from(runner)
    .where(
      and(
        gt(runner.lastSeenAt, new Date(at.getTime() - ONLINE_SECONDS * 1000)),
        runnerAlive(at),
      ),
    );
  const selections = await runnerSelections(db, rows);
  return rows.map(({ id, agents, labels, trackers }) => ({
    id,
    agents,
    labels,
    trackers,
    projects: selections.get(id)?.allowed ?? 'all',
  }));
}
