import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach } from 'vitest';
import {
  cliConnection,
  gitHostIssue,
  gitHostProject,
  job,
  jobEvent,
  jobRun,
  project,
  runner,
} from '../db/schema.ts';
import { type AuthHarness, START, authHarness, signedIn } from './auth-app.ts';
import type { ScratchOptions } from './postgres.ts';

export const SHOP = 'github.com/owner/shop';
export const STORE = 'github.com/owner/store';

export interface Answer {
  status: number;
  body: unknown;
}

export interface JobsTest {
  readonly h: AuthHarness;
  ada: { id: number; cookie: string };
  bob: { id: number; cookie: string };
  shopId: number;
  storeId: number;
  send: (
    method: 'GET' | 'POST' | 'PATCH',
    path: string,
    options?: { body?: unknown; cookie?: string | null },
  ) => Promise<Answer>;
  issue: (
    remote: string,
    number: number,
    options?: { title?: string; state?: string; labels?: string[] },
  ) => Promise<void>;
  addJob: (
    values: Omit<Partial<typeof job.$inferInsert>, 'issueRef'> & {
      issueNumber: number;
    },
  ) => Promise<number>;
  addRun: (
    jobId: number,
    values: Partial<typeof jobRun.$inferInsert> & { attempt: number },
  ) => Promise<number>;
  addEvent: (
    runId: number,
    sequence: number,
    kind: string,
    message: string,
  ) => Promise<void>;
  addRunner: (
    name: string,
    agents: string[],
    lastSeenAt: Date,
    lastUsedAt?: Date,
  ) => Promise<void>;
  stored: (id: number) => Promise<typeof job.$inferSelect | undefined>;
}

export function at(ms: number): Date {
  return new Date(START.getTime() + ms);
}

export async function removeProjectOnNextJobWrite(
  h: AuthHarness,
): Promise<void> {
  await h.db.execute(sql`
    create function remove_project_of_job() returns trigger
    language plpgsql as $$
    begin
      delete from ${project} where id = new.project_id;
      return null;
    end $$`);
  await h.db.execute(sql`
    create constraint trigger remove_project_on_job_write
    after insert or update on ${job}
    deferrable initially deferred
    for each row execute function remove_project_of_job()`);
}

type Current = () => AuthHarness;
type Ids = Pick<JobsTest, 'ada' | 'shopId'>;

async function sent(
  h: AuthHarness,
  method: string,
  path: string,
  { body, cookie }: { body?: unknown; cookie: string | null },
): Promise<Answer> {
  const headers: Record<string, string> = {};
  if (cookie !== null) headers['cookie'] = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await h.app().request(path, {
    method,
    headers,
    ...(body === undefined
      ? {}
      : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function addRunner(
  h: AuthHarness,
  accountId: number,
  key: number,
  {
    lastUsedAt,
    ...runnerRow
  }: { name: string; agents: string[]; lastSeenAt: Date; lastUsedAt: Date },
): Promise<void> {
  const [connection] = await h.db
    .insert(cliConnection)
    .values({
      accountId,
      machine: runnerRow.name,
      tokenHash: `hash-${String(key)}`,
      createdAt: START,
      lastUsedAt,
    })
    .returning({ id: cliConnection.id });
  await h.db.insert(runner).values({
    connectionId: connection?.id ?? 0,
    instance: `instance-${String(key).padStart(12, '0')}`,
    version: '2.2.0',
    labels: [],
    slots: 1,
    startedAt: START,
    ...runnerRow,
  });
}

function collected(
  current: Current,
  ids: Ids,
): Pick<JobsTest, 'issue' | 'addRunner'> {
  let keys = 0;
  return {
    issue: async (remote, number, { title, state, labels = [] } = {}) => {
      await current()
        .db.insert(gitHostIssue)
        .values({
          remote,
          ref: String(number),
          number,
          title: title ?? `Issue ${String(number)}`,
          state: state ?? 'open',
          labels: labels.map((name) => ({ name, color: null })),
          url: `https://${remote}/issues/${String(number)}`,
          createdAt: START,
          updatedAt: START,
        });
    },
    addRunner: async (name, agents, lastSeenAt, lastUsedAt = lastSeenAt) => {
      keys += 1;
      await addRunner(current(), ids.ada.id, keys, {
        name,
        agents,
        lastSeenAt,
        lastUsedAt,
      });
    },
  };
}

function jobData(
  current: Current,
  ids: Ids,
): Pick<JobsTest, 'addJob' | 'addRun' | 'addEvent' | 'stored'> {
  return {
    addJob: async ({ issueNumber, ...values }) => {
      const [row] = await current()
        .db.insert(job)
        .values({
          projectId: ids.shopId,
          issueRef: String(issueNumber),
          agent: 'claude-code',
          state: 'queued',
          createdBy: ids.ada.id,
          createdAt: START,
          queuedAt: START,
          ...values,
        })
        .returning({ id: job.id });
      return row?.id ?? 0;
    },
    addRun: async (jobId, values) => {
      const [row] = await current()
        .db.insert(jobRun)
        .values({
          jobId,
          runnerName: 'build-box',
          startedAt: START,
          leaseExpiresAt: at(60_000),
          ...values,
        })
        .returning({ id: jobRun.id });
      return row?.id ?? 0;
    },
    addEvent: async (runId, sequence, kind, message) => {
      await current()
        .db.insert(jobEvent)
        .values({ runId, sequence, kind, message, time: START });
    },
    stored: async (id) =>
      (await current().db.select().from(job).where(eq(job.id, id)))[0],
  };
}

async function addProject(
  h: AuthHarness,
  slug: string,
  remote: string,
): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({ name: slug, slug, remote, createdAt: START })
    .returning({ id: project.id });
  return row?.id ?? 0;
}

async function setUp(test: JobsTest, h: AuthHarness): Promise<void> {
  test.ada.id = await h.addAccount('ada@example.test', { name: 'Ada' });
  test.bob.id = await h.addAccount('bob@example.test', {
    name: 'Bob',
    role: 'manager',
  });
  test.ada.cookie = await signedIn(h.app(), 'ada@example.test');
  test.bob.cookie = await signedIn(h.app(), 'bob@example.test');
  test.shopId = await addProject(h, 'shop', SHOP);
  test.storeId = await addProject(h, 'store', STORE);
  await h.db.insert(gitHostProject).values({ remote: SHOP, agent: 'codex' });
}

export function jobsTest(options: ScratchOptions = {}): JobsTest {
  let harness: AuthHarness | undefined;
  const current = (): AuthHarness => {
    if (harness === undefined) throw new Error('No harness yet');
    return harness;
  };
  const ids: Ids = { ada: { id: 0, cookie: '' }, shopId: 0 };
  const test: JobsTest = {
    get h() {
      return current();
    },
    ada: ids.ada,
    bob: { id: 0, cookie: '' },
    get shopId() {
      return ids.shopId;
    },
    set shopId(id) {
      ids.shopId = id;
    },
    storeId: 0,
    send: (method, path, { body, cookie } = {}) =>
      sent(current(), method, path, {
        body,
        cookie: cookie === undefined ? test.ada.cookie : cookie,
      }),
    ...collected(current, ids),
    ...jobData(current, ids),
  };
  beforeEach(async () => {
    harness = await authHarness({ linkRoots: false, ...options });
    await setUp(test, harness);
  });
  afterEach(async () => {
    await current().close();
  });
  return test;
}
