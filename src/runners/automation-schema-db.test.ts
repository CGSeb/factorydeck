import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  account,
  gitHostIssue,
  gitHostProject,
  job,
  project,
} from '../db/schema.ts';
import { createTestDatabase } from '../test/postgres.ts';

const AT = new Date('2026-03-12T10:00:00Z');
const CHECK = '23514';
const UNIQUE = '23505';
const SHOP = 'github.com/example-org/shop';
const COMMENT = 'https://github.com/example-org/shop/issues/7#issuecomment-1';

let db: Database;
let close: () => Promise<void>;
let accountId: number;
let projectId: number;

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

let issueNumber = 0;

function addJob(extra: Partial<typeof job.$inferInsert> = {}) {
  issueNumber += 1;
  return db.insert(job).values({
    projectId,
    issueRef: String(issueNumber),
    agent: 'claude-code',
    state: 'queued',
    createdBy: accountId,
    createdAt: AT,
    queuedAt: AT,
    ...extra,
  });
}

function labels(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `l${String(index)}`);
}

beforeEach(async () => {
  ({ db, close } = await createTestDatabase());
  const [person] = await db
    .insert(account)
    .values({
      email: 'ada@example.test',
      name: 'Ada',
      passwordHash: 'x',
      role: 'dev',
      active: true,
      createdAt: AT,
    })
    .returning({ id: account.id });
  accountId = person?.id ?? 0;
  const [row] = await db
    .insert(project)
    .values({ name: 'Shop', slug: 'shop', remote: SHOP, createdAt: AT })
    .returning({ id: project.id });
  projectId = row?.id ?? 0;
});

afterEach(async () => {
  await close();
});

describe('job kinds', () => {
  it('stores a job as a build with no labels, no comment, no pull request and not automatic by default', async () => {
    await addJob();
    const [row] = await db.select().from(job);
    expect(row).toMatchObject({
      kind: 'build',
      commentUrl: null,
      pullRequest: null,
      runsOn: [],
      auto: false,
    });
  });

  it('accepts the four kinds and refuses another', async () => {
    expect(await refusal(() => addJob({ kind: 'fix' }))).toBe('accepted');
    expect(
      await refusal(() => addJob({ kind: 'answer', commentUrl: COMMENT })),
    ).toBe('accepted');
    expect(
      await refusal(() =>
        addJob({ kind: 'changes', commentUrl: COMMENT, pullRequest: 12 }),
      ),
    ).toBe('accepted');
    expect(await refusal(() => addJob({ kind: 'review' }))).toBe(CHECK);
  });

  it('requires a comment exactly for answer and changes, at most 500 characters', async () => {
    expect(await refusal(() => addJob({ kind: 'answer' }))).toBe(CHECK);
    expect(
      await refusal(() => addJob({ kind: 'changes', pullRequest: 3 })),
    ).toBe(CHECK);
    expect(
      await refusal(() => addJob({ kind: 'build', commentUrl: COMMENT })),
    ).toBe(CHECK);
    expect(
      await refusal(() => addJob({ kind: 'fix', commentUrl: COMMENT })),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ kind: 'answer', commentUrl: 'c'.repeat(501) }),
      ),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ kind: 'answer', commentUrl: '😀'.repeat(500) }),
      ),
    ).toBe('accepted');
  });

  it('requires a positive pull request exactly for changes', async () => {
    expect(
      await refusal(() => addJob({ kind: 'changes', commentUrl: COMMENT })),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ kind: 'changes', commentUrl: COMMENT, pullRequest: 0 }),
      ),
    ).toBe(CHECK);
    expect(
      await refusal(() =>
        addJob({ kind: 'answer', commentUrl: COMMENT, pullRequest: 4 }),
      ),
    ).toBe(CHECK);
    expect(await refusal(() => addJob({ pullRequest: 4 }))).toBe(CHECK);
  });

  it('keeps at most 20 runner labels on a job', async () => {
    expect(await refusal(() => addJob({ runsOn: labels(20) }))).toBe(
      'accepted',
    );
    expect(await refusal(() => addJob({ runsOn: labels(21) }))).toBe(CHECK);
  });

  it('keeps one queued or running job per issue whatever its kind', async () => {
    await addJob({ issueRef: '100' });
    issueNumber = 0;
    expect(
      await refusal(() =>
        db.insert(job).values({
          projectId,
          issueRef: '100',
          agent: 'claude-code',
          state: 'running',
          kind: 'answer',
          commentUrl: COMMENT,
          createdAt: AT,
          queuedAt: AT,
        }),
      ),
    ).toBe(UNIQUE);
  });
});

describe('project automation', () => {
  const change = (values: Partial<typeof project.$inferInsert>) => () =>
    db.update(project).set(values);

  it('defaults to no automation, no milestone, no limit and no labels', async () => {
    const [row] = await db.select().from(project);
    expect(row).toMatchObject({
      autoBuild: false,
      autoFix: false,
      autoMilestone: null,
      maxRunning: null,
      runnerLabels: [],
      priorityLabels: [],
    });
  });

  it('checks the milestone length, the running limit and the number of labels', async () => {
    expect(await refusal(change({ autoMilestone: '' }))).toBe(CHECK);
    expect(await refusal(change({ autoMilestone: 'm'.repeat(201) }))).toBe(
      CHECK,
    );
    expect(await refusal(change({ autoMilestone: 'm'.repeat(200) }))).toBe(
      'accepted',
    );
    expect(await refusal(change({ maxRunning: 0 }))).toBe(CHECK);
    expect(await refusal(change({ maxRunning: 33 }))).toBe(CHECK);
    expect(await refusal(change({ maxRunning: 32 }))).toBe('accepted');
    expect(await refusal(change({ maxRunning: 1 }))).toBe('accepted');
    expect(await refusal(change({ runnerLabels: labels(21) }))).toBe(CHECK);
    expect(await refusal(change({ runnerLabels: labels(20) }))).toBe(
      'accepted',
    );
    expect(await refusal(change({ priorityLabels: labels(11) }))).toBe(CHECK);
    expect(await refusal(change({ priorityLabels: labels(10) }))).toBe(
      'accepted',
    );
    expect(await refusal(change({ autoBuild: true, autoFix: true }))).toBe(
      'accepted',
    );
  });
});

describe('git host settings and the ready label', () => {
  const settings =
    (values: Partial<typeof gitHostProject.$inferInsert>) => () =>
      db.insert(gitHostProject).values({ remote: SHOP, ...values });

  it('defaults to no parallel workers, no merge method, not read and no ready history', async () => {
    await settings({})();
    await db.insert(gitHostIssue).values({
      remote: SHOP,
      ref: '1',
      number: 1,
      title: 'One',
      state: 'open',
      labels: [],
      url: 'https://example.test/1',
      createdAt: AT,
      updatedAt: AT,
    });
    expect(await db.select().from(gitHostProject)).toMatchObject([
      { parallelWorkers: null, mergeMethod: null, readyRead: false },
    ]);
    expect(await db.select().from(gitHostIssue)).toMatchObject([{ ready: [] }]);
  });

  it('checks the parallel workers and the merge method', async () => {
    expect(await refusal(settings({ parallelWorkers: 0 }))).toBe(CHECK);
    expect(await refusal(settings({ parallelWorkers: 33 }))).toBe(CHECK);
    expect(await refusal(settings({ mergeMethod: 'fast-forward' }))).toBe(
      CHECK,
    );
    expect(await refusal(settings({ mergeMethod: 'Squash' }))).toBe(CHECK);
    expect(
      await refusal(settings({ parallelWorkers: 32, mergeMethod: 'rebase' })),
    ).toBe('accepted');
  });
});
