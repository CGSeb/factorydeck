import { randomBytes } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { hashToken } from '../auth/secrets.ts';
import type { Database } from '../db/client.ts';
import { jobRun, runner, runnerToken } from '../db/schema.ts';

export const DEMO_CLI_LATEST_VERSION = '9.9.0';
export const DEMO_CLI_OLDER_VERSION = '9.8.2';

const DEMO_RUNNERS = [
  {
    name: 'demo-runner',
    version: DEMO_CLI_LATEST_VERSION,
    agents: ['claude-code'],
    labels: [],
    slots: 2,
  },
  {
    name: 'Demo-Box',
    version: DEMO_CLI_OLDER_VERSION,
    agents: ['claude-code', 'codex'],
    labels: ['gpu'],
    slots: 1,
  },
];

export async function addDemoRunners(
  db: Database,
  now: Date,
  managerId: number,
): Promise<void> {
  const [token] = await db
    .insert(runnerToken)
    .values({
      name: 'Demo runners',
      hash: hashToken(randomBytes(32).toString('base64url')),
      createdBy: managerId,
      createdAt: now,
      lastUsedAt: now,
    })
    .returning({ id: runnerToken.id });
  if (token === undefined) throw new Error('No demo runner token created');
  const added = await db
    .insert(runner)
    .values(
      DEMO_RUNNERS.map((item, index) => ({
        ...item,
        tokenId: token.id,
        instance: `demo-instance-${String(index + 1)}`,
        startedAt: now,
        lastSeenAt: now,
      })),
    )
    .returning({ id: runner.id, name: runner.name });
  for (const { id, name } of added) {
    await db
      .update(jobRun)
      .set({ runnerId: id })
      .where(and(eq(jobRun.runnerName, name), isNull(jobRun.endedAt)));
  }
}
