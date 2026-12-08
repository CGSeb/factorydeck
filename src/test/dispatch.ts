import { eq } from 'drizzle-orm';
import { afterEach, beforeEach } from 'vitest';
import type { Database } from '../db/client.ts';
import {
  account,
  gitHostIssue,
  gitHostMilestone,
  gitHostProject,
  gitHostRequest,
  job,
  project,
} from '../db/schema.ts';
import type { StageLabels } from '../git-host/outcome.ts';
import type { LabelChange } from '../git-host/types.ts';
import { type ScratchOptions, createTestDatabase } from './postgres.ts';

export const SHOP = 'github.com/example-org/shop';
export const T0 = new Date('2026-03-12T10:00:00.000Z');
export const READY = 'ready';
export const BUG = 'bug';

const LABELS: StageLabels = {
  blocked: 'blocked',
  needs_spec: 'needs-spec',
  review: 'review',
  working: 'working',
  ready: READY,
};

export function minutes(count: number): Date {
  return new Date(T0.getTime() + count * 60_000);
}

export interface IssueOptions {
  title?: string;
  state?: string;
  labels?: string[];
  milestone?: number | null;
  blockedBy?: (number | string)[];
  ready?: LabelChange[];
  createdAt?: Date;
}

export interface DispatchTest {
  readonly db: Database;
  readonly projectId: number;
  readonly personId: number;
  issue: (reference: number | string, options?: IssueOptions) => Promise<void>;
  milestone: (id: number, title: string, state?: string) => Promise<void>;
  request: (number: number, closes: number[], state: string) => Promise<void>;
  addJob: (
    values: Omit<Partial<typeof job.$inferInsert>, 'issueRef'> & {
      issueNumber: number;
    },
  ) => Promise<number>;
  setProject: (values: Partial<typeof project.$inferInsert>) => Promise<void>;
  setHost: (
    values: Partial<typeof gitHostProject.$inferInsert>,
  ) => Promise<void>;
  jobs: () => Promise<(typeof job.$inferSelect)[]>;
}

type Db = () => Database;

function issueRow(reference: number | string, options: IssueOptions) {
  const ref = String(reference);
  return {
    remote: SHOP,
    ref,
    number: typeof reference === 'number' ? reference : null,
    title: options.title ?? `Issue ${ref}`,
    state: options.state ?? 'open',
    labels: (options.labels ?? [READY]).map((name) => ({ name, color: null })),
    url: `https://${SHOP}/issues/${ref}`,
    createdAt: options.createdAt ?? T0,
    updatedAt: T0,
    milestone: options.milestone ?? null,
    blockedBy: (options.blockedBy ?? []).map(String),
    ready: options.ready ?? [],
  };
}

function requestRow(number: number, closes: number[], state: string) {
  return {
    remote: SHOP,
    number,
    title: `Request ${String(number)}`,
    state,
    draft: false,
    headBranch: `feat/${String(number)}`,
    url: `https://${SHOP}/pull/${String(number)}`,
    createdAt: T0,
    mergedAt: state === 'merged' ? T0 : null,
    updatedAt: T0,
    closes: closes.map(String),
    checks: 'passing',
  };
}

function gitHostData(
  db: Db,
): Pick<DispatchTest, 'issue' | 'milestone' | 'request' | 'setHost'> {
  return {
    issue: async (reference, options = {}) => {
      await db().insert(gitHostIssue).values(issueRow(reference, options));
    },
    milestone: async (id, title, state = 'open') => {
      await db()
        .insert(gitHostMilestone)
        .values({ remote: SHOP, id, title, state });
    },
    request: async (number, closes, state) => {
      await db()
        .insert(gitHostRequest)
        .values(requestRow(number, closes, state));
    },
    setHost: async (values) => {
      await db()
        .update(gitHostProject)
        .set(values)
        .where(eq(gitHostProject.remote, SHOP));
    },
  };
}

function jobData(
  db: Db,
  ids: { projectId: number; personId: number },
): Pick<DispatchTest, 'addJob' | 'setProject' | 'jobs'> {
  return {
    addJob: async ({ issueNumber, ...values }) => {
      const [row] = await db()
        .insert(job)
        .values({
          projectId: ids.projectId,
          issueRef: String(issueNumber),
          agent: 'claude-code',
          state: 'queued',
          createdBy: ids.personId,
          createdAt: T0,
          queuedAt: T0,
          ...values,
        })
        .returning({ id: job.id });
      return row?.id ?? 0;
    },
    setProject: async (values) => {
      await db()
        .update(project)
        .set(values)
        .where(eq(project.id, ids.projectId));
    },
    jobs: () => db().select().from(job).orderBy(job.id),
  };
}

async function seed(
  db: Database,
): Promise<{ projectId: number; personId: number }> {
  const [person] = await db
    .insert(account)
    .values({
      email: 'ada@example.test',
      name: 'Ada',
      passwordHash: 'x',
      role: 'dev',
      active: true,
      createdAt: T0,
    })
    .returning({ id: account.id });
  const [row] = await db
    .insert(project)
    .values({
      name: 'Shop',
      slug: 'shop',
      remote: SHOP,
      createdAt: T0,
      autoBuild: true,
      autoFix: true,
      runnerLabels: ['linux'],
      tokenCiphertext: 'stored-token-ciphertext',
    })
    .returning({ id: project.id });
  await db.insert(gitHostProject).values({
    remote: SHOP,
    gitHost: 'github',
    repository: 'example-org/shop',
    syncedFrom: T0,
    stageLabels: LABELS,
    bugLabel: BUG,
    agent: 'codex',
  });
  return { projectId: row?.id ?? 0, personId: person?.id ?? 0 };
}

export function dispatchTest(options: ScratchOptions = {}): DispatchTest {
  let current: { db: Database; close: () => Promise<void> } | undefined;
  const db = (): Database => {
    if (current === undefined) throw new Error('No database yet');
    return current.db;
  };
  const ids = { projectId: 0, personId: 0 };
  const test: DispatchTest = {
    get db() {
      return db();
    },
    get projectId() {
      return ids.projectId;
    },
    get personId() {
      return ids.personId;
    },
    ...gitHostData(db),
    ...jobData(db, ids),
  };
  beforeEach(async () => {
    current = await createTestDatabase(options);
    Object.assign(ids, await seed(db()));
  });
  afterEach(async () => {
    await current?.close();
  });
  return test;
}
