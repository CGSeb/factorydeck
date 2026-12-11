import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, STORE, at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

interface Listed {
  jobs: { id: number; state: string; project: string }[];
  queue: unknown;
  counts: unknown;
}

async function listed(query = ''): Promise<Listed> {
  const answer = await t.send('GET', `/api/jobs${query}`);
  expect(answer.status).toBe(200);
  return answer.body as Listed;
}

async function oneJob(id: number): Promise<Record<string, unknown>> {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  expect(answer.status).toBe(200);
  return (answer.body as { job: Record<string, unknown> }).job;
}

describe('GET /api/jobs', () => {
  it('lists running, then queued, then ended jobs with the queue and the counts', async () => {
    await t.issue(SHOP, 1, { title: 'First' });
    const older = await t.addJob({ issueNumber: 1, queuedAt: at(1000) });
    const newer = await t.addJob({
      issueNumber: 2,
      state: 'failed',
      queuedAt: at(5000),
      finishedAt: at(6000),
      failure: 'Exit code 1',
      result: 'Gave up',
    });
    const tie = await t.addJob({
      projectId: t.storeId,
      issueNumber: 1,
      state: 'running',
      queuedAt: at(5000),
      cancelRequestedAt: at(5500),
      cancelRequestedBy: t.bob.id,
    });
    const answer = await t.send('GET', '/api/jobs');
    expect(answer).toMatchObject({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        queue: { queued: 1, oldestQueuedAt: at(1000).toISOString() },
        counts: { all: 3, queued: 1, running: 1, ended: 1, failed: 1 },
      },
    });
    const { jobs } = answer.body as { jobs: Record<string, unknown>[] };
    expect(jobs.map((row) => row['id'])).toEqual([tie, older, newer]);
    expect(jobs[0]).toMatchObject({
      project: 'store',
      projectName: 'store',
      issue: { number: 1, reference: '1', title: null },
      cancelRequested: true,
      waitingFor: null,
    });
    expect(jobs[2]).toMatchObject({
      state: 'failed',
      finishedAt: at(6000).toISOString(),
      failure: 'Exit code 1',
      result: 'Gave up',
      cancelRequested: false,
      waitingFor: null,
    });
    expect(jobs[1]).toMatchObject({
      issue: { number: 1, reference: '1', title: 'First' },
      waitingFor: { agent: 'claude-code' },
    });
  });

  it('filters by project and state, keeping the counts of the projects', async () => {
    await t.addJob({ issueNumber: 1 });
    await t.addJob({ issueNumber: 2, state: 'running', queuedAt: at(10) });
    await t.addJob({ issueNumber: 3, state: 'cancelled', queuedAt: at(20) });
    await t.addJob({ issueNumber: 4, state: 'succeeded', queuedAt: at(30) });
    await t.addJob({ projectId: t.storeId, issueNumber: 1, queuedAt: at(40) });
    const ended = await listed('?project=shop&state=ended');
    expect(ended.jobs.map((row) => row.state)).toEqual([
      'succeeded',
      'cancelled',
    ]);
    expect(ended.queue).toEqual({
      queued: 1,
      oldestQueuedAt: START.toISOString(),
    });
    expect(ended.counts).toEqual({
      all: 4,
      queued: 1,
      running: 1,
      ended: 2,
      succeeded: 1,
      failed: 0,
      cancelled: 1,
    });
    const queued = await listed('?state=queued&state=running');
    expect(queued.jobs.map((row) => row.project)).toEqual(['shop', 'store']);
    expect(queued.counts).toEqual({
      all: 5,
      queued: 2,
      running: 1,
      ended: 2,
      succeeded: 1,
      failed: 0,
      cancelled: 1,
    });
    expect((await listed('?project=&state=')).jobs).toHaveLength(5);
  });

  it('shows nothing for an unknown project', async () => {
    await t.addJob({ issueNumber: 1 });
    expect(await listed('?project=Shop')).toMatchObject({
      status: 'ok',
      jobs: [],
      queue: { queued: 0, oldestQueuedAt: null },
      counts: { all: 0, ended: 0 },
    });
  });

  it.each(['Queued', 'done', 'all'])('refuses the state %j', async (state) => {
    expect(await t.send('GET', `/api/jobs?state=${state}`)).toEqual({
      status: 400,
      body: { error: 'Unknown state' },
    });
  });

  it('lists every open job and the 200 most recently ended, counting beyond them', async () => {
    await t.h.db.insert(job).values(
      Array.from({ length: 260 }, (_, index) => ({
        projectId: t.shopId,
        issueRef: String(index + 1),
        agent: 'codex',
        state:
          index % 10 === 0 ? 'queued' : index % 10 === 1 ? 'running' : 'failed',
        createdAt: START,
        queuedAt: at(index * 1000),
        finishedAt: index % 10 > 1 ? at(500_000 - index * 1000) : null,
      })),
    );
    const all = await listed();
    expect(all.jobs).toHaveLength(252);
    expect(all.jobs.slice(0, 26).every((row) => row.state === 'running')).toBe(
      true,
    );
    expect(all.jobs.slice(26, 52).every((row) => row.state === 'queued')).toBe(
      true,
    );
    expect(all.counts).toEqual({
      all: 260,
      queued: 26,
      running: 26,
      ended: 208,
      succeeded: 0,
      failed: 208,
      cancelled: 0,
    });
    expect(all.queue).toEqual({
      queued: 26,
      oldestQueuedAt: START.toISOString(),
    });
    expect((await listed('?state=queued')).jobs).toHaveLength(26);
    expect((await listed('?state=running')).jobs).toHaveLength(26);
    expect((await listed('?state=ended')).jobs).toHaveLength(200);
  });

  it('says a queued job waits for its agent until an online runner reports it', async () => {
    const id = await t.addJob({ issueNumber: 1, agent: 'codex' });
    await t.addRunner('old-box', ['codex'], at(-90_000));
    await t.addRunner('gone-box', ['codex'], START, at(-30 * 86_400_000));
    await t.addRunner('claude-box', ['claude-code'], START);
    expect(await oneJob(id)).toMatchObject({ waitingFor: { agent: 'codex' } });
    await t.addRunner('codex-box', ['claude-code', 'codex'], at(-89_999));
    expect(await oneJob(id)).toMatchObject({ waitingFor: null });
  });

  it('shows the latest run and its last action of a running job', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    await t.addRun(id, {
      attempt: 1,
      runnerName: 'first-box',
      endedAt: at(10),
      outcome: 'lost',
    });
    const run = await t.addRun(id, {
      attempt: 2,
      runnerName: 'second-box',
      startedAt: at(20),
    });
    await t.addEvent(run, 1, 'action', 'Read the spec');
    await t.addEvent(run, 2, 'action', 'Ran the tests');
    await t.addEvent(run, 3, 'text', 'Thinking');
    expect(await oneJob(id)).toMatchObject({
      runner: 'second-box',
      startedAt: at(20).toISOString(),
      lastAction: 'Ran the tests',
    });
  });

  it('shows no last action for an ended job and no run for a queued one', async () => {
    const ended = await t.addJob({ issueNumber: 1, state: 'succeeded' });
    const run = await t.addRun(ended, {
      attempt: 1,
      endedAt: at(5),
      outcome: 'succeeded',
    });
    await t.addEvent(run, 1, 'action', 'Pushed');
    expect(await oneJob(ended)).toMatchObject({
      runner: 'build-box',
      startedAt: START.toISOString(),
      lastAction: null,
    });
    const queued = await t.addJob({ issueNumber: 2 });
    await t.addRun(queued, { attempt: 1, endedAt: at(5), outcome: 'failed' });
    expect(await oneJob(queued)).toMatchObject({
      runner: null,
      startedAt: null,
      lastAction: null,
    });
  });
});

describe('GET /api/jobs/<id>', () => {
  it('answers the job with every run by attempt', async () => {
    const id = await t.addJob({
      projectId: t.storeId,
      issueNumber: 3,
      state: 'failed',
    });
    await t.issue(STORE, 3, { title: 'Store issue' });
    const second = await t.addRun(id, {
      attempt: 2,
      runnerName: 'b-box',
      startedAt: at(100),
      endedAt: at(200),
      outcome: 'failed',
      exitCode: 1,
      recordingStopped: true,
    });
    const first = await t.addRun(id, {
      attempt: 1,
      endedAt: at(50),
      outcome: 'lost',
    });
    const answer = await t.send('GET', `/api/jobs/${String(id)}?project=shop`);
    expect(answer).toMatchObject({
      status: 200,
      body: {
        status: 'ok',
        refreshSeconds: 10,
        job: {
          id,
          project: 'store',
          issue: { number: 3, title: 'Store issue' },
          runner: 'b-box',
        },
        runs: [
          {
            id: first,
            attempt: 1,
            runner: 'build-box',
            startedAt: START.toISOString(),
            endedAt: at(50).toISOString(),
            outcome: 'lost',
            exitCode: null,
            recordingStopped: false,
          },
          {
            id: second,
            attempt: 2,
            runner: 'b-box',
            startedAt: at(100).toISOString(),
            endedAt: at(200).toISOString(),
            outcome: 'failed',
            exitCode: 1,
            recordingStopped: true,
          },
        ],
      },
    });
  });

  it.each(['999', '0', 'abc', '1.5', '99999999999999999999'])(
    'answers Job not found for %j',
    async (id) => {
      expect(await t.send('GET', `/api/jobs/${id}`)).toEqual({
        status: 404,
        body: { error: 'Job not found' },
      });
    },
  );

  it('needs a signed-in account and a reachable database', async () => {
    const id = await t.addJob({ issueNumber: 1 });
    expect(
      (await t.send('GET', `/api/jobs/${String(id)}`, { cookie: null })).status,
    ).toBe(401);
    const down = await t.h.app(false).request(`/api/jobs/${String(id)}`, {
      headers: { cookie: t.ada.cookie },
    });
    expect(down.status).toBe(503);
  });
});
