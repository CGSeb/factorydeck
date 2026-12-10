import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  account,
  cliConnection,
  gitHostProject,
  job,
  jobEvent,
  jobRun,
  project,
  runner,
} from '../db/schema.ts';
import { removeProject } from '../team/remove-project.ts';
import { createTestDatabase } from '../test/postgres.ts';

const AT = new Date('2026-03-12T10:00:00Z');
const CHECK = '23514';
const UNIQUE = '23505';

let db: Database;
let close: () => Promise<void>;
let accountId: number;
let projectId: number;
let connectionId: number;

function codeOf(error: unknown): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return 'cause' in error ? codeOf(error.cause) : undefined;
}

async function refusal(write: () => Promise<unknown>): Promise<unknown> {
  try {
    await write();
  } catch (error) {
    return codeOf(error);
  }
  return 'accepted';
}

async function addAccount(email: string): Promise<number> {
  const [row] = await db
    .insert(account)
    .values({
      email,
      name: email.split('@')[0] ?? email,
      passwordHash: 'x',
      role: 'dev',
      active: true,
      createdAt: AT,
    })
    .returning({ id: account.id });
  return row?.id ?? 0;
}

async function addConnection(machine = 'laptop'): Promise<number> {
  const [row] = await db
    .insert(cliConnection)
    .values({
      accountId,
      machine,
      tokenHash: `hash-${machine}-${Math.random()}`,
      createdAt: AT,
      lastUsedAt: AT,
    })
    .returning({ id: cliConnection.id });
  return row?.id ?? 0;
}

function runnerRow(extra: Partial<typeof runner.$inferInsert> = {}) {
  return {
    connectionId,
    name: 'laptop',
    instance: 'instance-0123456789',
    version: '2.2.0',
    agents: ['claude-code'],
    labels: [],
    slots: 1,
    startedAt: AT,
    lastSeenAt: AT,
    ...extra,
  };
}

async function addRunner(): Promise<number> {
  const [row] = await db
    .insert(runner)
    .values(runnerRow())
    .returning({ id: runner.id });
  return row?.id ?? 0;
}

function jobRow(extra: Partial<typeof job.$inferInsert> = {}) {
  return {
    projectId,
    issueRef: '7',
    agent: 'claude-code',
    state: 'queued',
    createdBy: accountId,
    createdAt: AT,
    queuedAt: AT,
    ...extra,
  };
}

async function addJob(
  extra: Partial<typeof job.$inferInsert> = {},
): Promise<number> {
  const [row] = await db
    .insert(job)
    .values(jobRow(extra))
    .returning({ id: job.id });
  return row?.id ?? 0;
}

function runRow(jobId: number, extra: Partial<typeof jobRun.$inferInsert>) {
  return {
    jobId,
    attempt: 1,
    runnerName: 'laptop',
    startedAt: AT,
    leaseExpiresAt: AT,
    ...extra,
  };
}

async function addRun(
  jobId: number,
  extra: Partial<typeof jobRun.$inferInsert> = {},
): Promise<number> {
  const [row] = await db
    .insert(jobRun)
    .values(runRow(jobId, extra))
    .returning({ id: jobRun.id });
  return row?.id ?? 0;
}

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  accountId = await addAccount('ada@example.test');
  const [row] = await db
    .insert(project)
    .values({
      name: 'Shop',
      slug: 'shop',
      remote: 'github.com/example-org/shop',
      createdAt: AT,
    })
    .returning({ id: project.id });
  projectId = row?.id ?? 0;
  connectionId = await addConnection();
});

afterEach(async () => {
  await close();
});

describe('runner and job tables', () => {
  it('adds the agent of a project remote, empty until it is collected', async () => {
    await db
      .insert(gitHostProject)
      .values({ remote: 'github.com/example-org/shop' });
    const [row] = await db.select().from(gitHostProject);
    expect(row?.agent).toBeNull();
  });

  it('stores a runner with empty lists and refuses slots outside 1 to 16 and a second runner of a connection', async () => {
    await db.insert(runner).values(runnerRow({ agents: [], slots: 16 }));
    expect(
      await db
        .select({ agents: runner.agents, labels: runner.labels })
        .from(runner),
    ).toEqual([{ agents: [], labels: [] }]);
    const other = await addConnection('desk');
    for (const slots of [0, 17]) {
      expect(
        await refusal(() =>
          db.insert(runner).values(runnerRow({ connectionId: other, slots })),
        ),
      ).toBe(CHECK);
    }
    expect(await refusal(() => db.insert(runner).values(runnerRow()))).toBe(
      UNIQUE,
    );
  });

  it('checks the job issue number, state and text lengths', async () => {
    expect(await refusal(() => addJob({ issueRef: '0' }))).toBe(CHECK);
    expect(await refusal(() => addJob({ state: 'paused' }))).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ state: 'failed', failure: 'f'.repeat(501) }),
      ),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ state: 'failed', cancelReason: 'c'.repeat(501) }),
      ),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ state: 'succeeded', result: 'r'.repeat(4001) }),
      ),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({
          state: 'succeeded',
          result: '😀'.repeat(2000),
          failure: 'f'.repeat(500),
          cancelReason: 'c'.repeat(500),
        }),
      ),
    ).toBe('accepted');
  });

  it('allows one queued or running job per issue of a project', async () => {
    await addJob();
    expect(await refusal(() => addJob())).toBe(UNIQUE);
    expect(await refusal(() => addJob({ state: 'running' }))).toBe(UNIQUE);
    expect(await refusal(() => addJob({ state: 'failed' }))).toBe('accepted');
    expect(await refusal(() => addJob({ issueRef: '8' }))).toBe('accepted');
    await db.update(job).set({ state: 'succeeded' });
    expect(await refusal(() => addJob({ state: 'running' }))).toBe('accepted');
  });

  it('checks the attempt, the outcome and that a run ends with an outcome', async () => {
    const jobId = await addJob({ state: 'running' });
    expect(await refusal(() => addRun(jobId, { attempt: 0 }))).toBe(CHECK);
    expect(
      await refusal(() => addRun(jobId, { endedAt: AT, outcome: 'done' })),
    ).toBe(CHECK);
    expect(await refusal(() => addRun(jobId, { endedAt: AT }))).toBe(CHECK);
    expect(await refusal(() => addRun(jobId, { outcome: 'lost' }))).toBe(CHECK);
    await addRun(jobId, { endedAt: AT, outcome: 'idle' });
    expect(await refusal(() => addRun(jobId))).toBe(UNIQUE);
    const [run] = await db
      .select({
        recordedBytes: jobRun.recordedBytes,
        recordingStopped: jobRun.recordingStopped,
      })
      .from(jobRun);
    expect(run).toEqual({ recordedBytes: 0, recordingStopped: false });
  });

  it('keeps a pause time only on a run that has not ended', async () => {
    const jobId = await addJob({ state: 'running' });
    const ended = { endedAt: AT, outcome: 'lost' };
    expect(
      await refusal(() => addRun(jobId, { ...ended, pausedUntil: AT })),
    ).toBe(CHECK);
    const paused = await addRun(jobId, { pausedUntil: AT });
    expect(
      await refusal(() =>
        db.update(jobRun).set(ended).where(eq(jobRun.id, paused)),
      ),
    ).toBe(CHECK);
  });

  it('checks the event sequence, kind and message length, one event per sequence of a run', async () => {
    const runId = await addRun(await addJob({ state: 'running' }));
    const event = (extra: Partial<typeof jobEvent.$inferInsert>) =>
      db.insert(jobEvent).values({
        runId,
        sequence: 1,
        time: AT,
        kind: 'text',
        message: 'Hello',
        ...extra,
      });
    expect(await refusal(() => event({ sequence: 0 }))).toBe(CHECK);
    expect(await refusal(() => event({ kind: 'debug' }))).toBe(CHECK);
    expect(await refusal(() => event({ message: 'm'.repeat(4001) }))).toBe(
      CHECK,
    );
    await event({ message: 'm'.repeat(4000) });
    expect(await refusal(() => event({ kind: 'summary' }))).toBe(UNIQUE);
  });
});

describe('what goes with a deleted row', () => {
  it('deletes the runner of a deleted connection and keeps its runs without it', async () => {
    const runnerId = await addRunner();
    const runId = await addRun(await addJob({ state: 'running' }), {
      runnerId,
    });
    await db.delete(cliConnection).where(eq(cliConnection.id, connectionId));
    expect(await db.select().from(runner)).toEqual([]);
    const [run] = await db
      .select({ runnerId: jobRun.runnerId, runnerName: jobRun.runnerName })
      .from(jobRun)
      .where(eq(jobRun.id, runId));
    expect(run).toEqual({ runnerId: null, runnerName: 'laptop' });
  });

  it('deletes the jobs, runs and events of a removed project', async () => {
    const runId = await addRun(await addJob({ state: 'running' }));
    await db
      .insert(jobEvent)
      .values({ runId, sequence: 1, time: AT, kind: 'text', message: 'Hi' });
    expect(await removeProject(db, projectId, AT)).toBe('removed');
    expect(await db.select().from(job)).toEqual([]);
    expect(await db.select().from(jobRun)).toEqual([]);
    expect(await db.select().from(jobEvent)).toEqual([]);
  });

  it('empties who created a job and who cancelled it when the account is deleted', async () => {
    const other = await addAccount('bob@example.test');
    await addJob({ createdBy: other, cancelRequestedBy: other });
    await db.delete(account).where(eq(account.id, other));
    expect(
      await db
        .select({
          createdBy: job.createdBy,
          cancelRequestedBy: job.cancelRequestedBy,
        })
        .from(job),
    ).toEqual([{ createdBy: null, cancelRequestedBy: null }]);
  });
});
