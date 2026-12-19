import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { job, jobRun, project } from '../db/schema.ts';
import { featureDetail } from '../features/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { sessionDetail } from '../sessions/query.ts';
import { sessionTokens } from '../stats/run-tokens.ts';
import {
  rolloutPath,
  sessionMeta,
  taskComplete,
  taskStarted,
  turnContext,
  usageRecord,
  userMessage,
} from '../test/codex-logs.ts';
import { storeAsLocalIngestion } from '../test/local-ingestion.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { type Line, sessionsFolder, writeLog } from '../test/session-logs.ts';

const NOW = new Date('2026-12-01T00:00:00Z');

let db: Database;
let close: () => Promise<void>;
let claude: string;
let codex: string;
let work: string;

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  claude = await sessionsFolder();
  codex = join(await sessionsFolder(), 'sessions');
  work = await sessionsFolder();
});

afterEach(async () => {
  await close();
});

function rootLines(): Line[] {
  return [
    sessionMeta({ id: 'root-1', cwd: work, at: 0 }),
    turnContext(1, 'gpt-test-1'),
    taskStarted(1),
    userMessage(1),
    usageRecord(2, 'resp_1', { input: 100, output: 10 }),
    taskComplete(9, 'Build finished.'),
  ];
}

function child(id: string, agentPath: string, input: number): Line[] {
  return [
    sessionMeta({ id, sessionId: 'root-1', parent: 'root-1', agentPath }),
    turnContext(3, 'gpt-test-1'),
    usageRecord(4, `resp_${id}`, { input, output: 0 }),
  ];
}

async function linkJob(): Promise<void> {
  const [found] = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.slug, work));
  const [created] = await db
    .insert(job)
    .values({
      projectId: found?.id ?? 0,
      issueRef: '12',
      agent: 'codex',
      state: 'succeeded',
      createdAt: NOW,
      queuedAt: NOW,
      finishedAt: NOW,
    })
    .returning({ id: job.id });
  await db.insert(jobRun).values({
    jobId: created?.id ?? 0,
    attempt: 1,
    runnerName: 'box',
    startedAt: NOW,
    leaseExpiresAt: NOW,
    endedAt: NOW,
    outcome: 'succeeded',
    sessionId: 'root-1',
  });
}

async function sync(): Promise<void> {
  await storeAsLocalIngestion(db, claude, { codexFolder: codex, wsl: false });
}

async function issueTotals() {
  const detail = await featureDetail(
    db,
    { project: work, reference: '12' },
    { period: 'all', timeZone: 'UTC', now: NOW },
    {
      config: DEFAULT_CONFIG,
      state: { inactiveAfterMinutes: 30, now: NOW },
    },
  );
  return {
    sessions: detail?.sessions.map(({ id, tokens }) => ({ id, tokens })),
    roles: detail?.roles
      .map(({ role, tokens }) => ({ role, tokens }))
      .sort((a, b) => a.role.localeCompare(b.role)),
  };
}

describe('a Codex build started by a runner job', () => {
  it('links the session to the job and splits the issue by role, the same after a second sync', async () => {
    await writeLog(rolloutPath(codex, 'root-1'), rootLines());
    await writeLog(
      rolloutPath(codex, 'w-1'),
      child('w-1', '/root/worker_for_12', 3000),
    );
    await writeLog(
      rolloutPath(codex, 'r-1'),
      child('r-1', '/root/review_12', 2000),
    );
    await writeLog(
      rolloutPath(codex, 's-1'),
      child('s-1', '/root/ship_12', 500),
    );
    await sync();
    await linkJob();
    const expected = {
      sessions: [{ id: 'root-1', tokens: 5610 }],
      roles: [
        { role: 'builder', tokens: 3000 },
        { role: 'main', tokens: 110 },
        { role: 'reviewer', tokens: 2000 },
        { role: 'shipper', tokens: 500 },
      ],
    };
    expect(await issueTotals()).toEqual(expected);
    expect(await sessionTokens(db, ['root-1'])).toEqual(
      new Map([['root-1', 5610]]),
    );
    await sync();
    expect(await issueTotals()).toEqual(expected);
    expect(await sessionTokens(db, ['root-1'])).toEqual(
      new Map([['root-1', 5610]]),
    );
  });

  it('shows the role and the work item of each named sub-agent on the session detail', async () => {
    await writeLog(rolloutPath(codex, 'root-1'), rootLines());
    await writeLog(
      rolloutPath(codex, 'w-1'),
      child('w-1', '/root/worker_for_12', 3000),
    );
    await writeLog(
      rolloutPath(codex, 'r-1'),
      child('r-1', '/root/review_12', 2000),
    );
    await writeLog(
      rolloutPath(codex, 's-1'),
      child('s-1', '/root/ship_12', 500),
    );
    await sync();
    await linkJob();
    const detail = await sessionDetail(
      db,
      'root-1',
      { inactiveAfterMinutes: 30, now: NOW },
      DEFAULT_CONFIG,
    );
    expect(detail?.workItemReference).toBe('12');
    expect(
      detail?.subAgents
        .map(({ role, workItemReference, tokens }) => ({
          role,
          workItemReference,
          tokens,
        }))
        .sort((a, b) => a.role.localeCompare(b.role)),
    ).toEqual([
      { role: 'builder', workItemReference: '12', tokens: 3000 },
      { role: 'reviewer', workItemReference: '12', tokens: 2000 },
      { role: 'shipper', workItemReference: '12', tokens: 500 },
    ]);
  });
});
