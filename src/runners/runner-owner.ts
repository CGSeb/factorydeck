import {
  type SQL,
  and,
  eq,
  exists,
  gt,
  isNotNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { CONNECTION_LIFETIME_MS } from '../cli-login/connections.ts';
import type { Database } from '../db/client.ts';
import { cliConnection, runner } from '../db/schema.ts';

export const TOKEN_RUNNER_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export type RunnerOwner =
  { connectionId: number } | { tokenId: number; name: string };

export function sameName(name: string): SQL {
  return sql`lower(${runner.name}) = lower(${name})`;
}

export function ownedBy(owner: RunnerOwner): SQL {
  if ('connectionId' in owner) {
    return eq(runner.connectionId, owner.connectionId);
  }
  return (
    and(eq(runner.tokenId, owner.tokenId), sameName(owner.name)) ?? sql`false`
  );
}

function tokenRunnerAlive(at: Date): SQL {
  return gt(
    runner.lastSeenAt,
    new Date(at.getTime() - TOKEN_RUNNER_LIFETIME_MS),
  );
}

export function runnerAlive(at: Date): SQL {
  return (
    or(
      exists(
        sql`(select 1 from ${cliConnection} where ${cliConnection.id} = ${runner.connectionId} and ${cliConnection.lastUsedAt} > ${new Date(at.getTime() - CONNECTION_LIFETIME_MS).toISOString()}::timestamptz)`,
      ),
      and(isNotNull(runner.tokenId), tokenRunnerAlive(at)),
    ) ?? sql`false`
  );
}

export async function deleteStaleTokenRunners(
  db: Database,
  at: Date,
): Promise<void> {
  await db
    .delete(runner)
    .where(
      and(
        isNotNull(runner.tokenId),
        lte(
          runner.lastSeenAt,
          new Date(at.getTime() - TOKEN_RUNNER_LIFETIME_MS),
        ),
      ),
    );
}
