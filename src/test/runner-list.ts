import { beforeEach } from 'vitest';
import { cliConnection, job, jobRun, project } from '../db/schema.ts';
import { DAY_MS, START, signedIn } from './auth-app.ts';
import { BEAT, type HeartbeatTest, heartbeatTest } from './runner-heartbeat.ts';

export const RUNNERS = '/api/runners';
export const NOT_RESPONDING_MS = 90_000;

interface State {
  managerCookie: string;
  projectId: number;
}

export interface RunnerListTest {
  readonly t: HeartbeatTest;
  readonly managerCookie: string;
  list: (cookie?: string) => Promise<Response>;
  remove: (id: number | string, cookie?: string) => Promise<Response>;
  startRunner: (
    machine: string,
    cookie?: string,
    body?: object,
  ) => Promise<{ token: string; id: number }>;
  addJob: (issueNumber: number, state?: string) => Promise<number>;
  addRun: (
    runnerId: number,
    issueNumber: number,
    endedAt?: Date | null,
  ) => Promise<void>;
  expireConnections: () => Promise<void>;
  names: () => Promise<string[]>;
}

function field(body: unknown, key: string): unknown {
  return typeof body === 'object' && body !== null && key in body
    ? Object.entries(body).find(([name]) => name === key)?.[1]
    : undefined;
}

function namesOf(body: unknown): string[] {
  const runners = field(body, 'runners');
  return Array.isArray(runners)
    ? runners.map((runner) => String(field(runner, 'name')))
    : [];
}

async function addJob(
  t: HeartbeatTest,
  projectId: number,
  issueNumber: number,
  state = 'running',
): Promise<number> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId,
      issueRef: String(issueNumber),
      agent: 'claude-code',
      state,
      createdAt: START,
      queuedAt: START,
    })
    .returning({ id: job.id });
  return created?.id ?? 0;
}

async function addRun(
  t: HeartbeatTest,
  jobId: number,
  runnerId: number,
  endedAt: Date | null,
): Promise<void> {
  await t.h.db.insert(jobRun).values({
    jobId,
    attempt: 1,
    runnerId,
    runnerName: 'runner',
    startedAt: START,
    leaseExpiresAt: START,
    endedAt,
    outcome: endedAt === null ? null : 'lost',
  });
}

async function prepare(t: HeartbeatTest, state: State): Promise<void> {
  await t.h.addAccount('grace@example.test', {
    name: 'Grace',
    role: 'manager',
  });
  state.managerCookie = await signedIn(t.h.app(), 'grace@example.test');
  const [row] = await t.h.db
    .insert(project)
    .values({
      name: 'Shop',
      slug: 'shop',
      remote: 'github.com/example-org/shop',
      createdAt: START,
    })
    .returning({ id: project.id });
  state.projectId = row?.id ?? 0;
}

export function runnerListTest(): RunnerListTest {
  const t = heartbeatTest();
  const state: State = { managerCookie: '', projectId: 0 };
  beforeEach(() => prepare(t, state));
  const list = (cookie = t.cookie) => t.get(RUNNERS, { cookie });
  return {
    t,
    get managerCookie() {
      return state.managerCookie;
    },
    list,
    remove: (id, cookie = state.managerCookie) =>
      Promise.resolve(
        t.h.app().request(`${RUNNERS}/${String(id)}`, {
          method: 'DELETE',
          headers: { cookie },
        }),
      ),
    startRunner: async (machine, cookie = t.cookie, body = BEAT) => {
      const token = await t.connect(cookie, machine);
      const answer: unknown = await (await t.beat(token, body)).json();
      return { token, id: Number(field(answer, 'runnerId')) };
    },
    addJob: (issueNumber, jobState) =>
      addJob(t, state.projectId, issueNumber, jobState),
    addRun: async (runnerId, issueNumber, endedAt = null) => {
      const jobId = await addJob(
        t,
        state.projectId,
        issueNumber,
        endedAt === null ? 'running' : 'failed',
      );
      await addRun(t, jobId, runnerId, endedAt);
    },
    expireConnections: async () => {
      await t.h.db
        .update(cliConnection)
        .set({ lastUsedAt: new Date(t.h.clock.getTime() - 30 * DAY_MS) });
    },
    names: async () => namesOf(await (await list()).json()),
  };
}
