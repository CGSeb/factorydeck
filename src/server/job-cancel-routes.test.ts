import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

function cancel(id: number, cookie?: string) {
  return t.send('POST', `/api/jobs/${String(id)}/cancel`, {
    body: { reason: 'ignored' },
    ...(cookie === undefined ? {} : { cookie }),
  });
}

function rerun(id: number) {
  return t.send('POST', `/api/jobs/${String(id)}/rerun`, {
    body: { agent: 'ignored' },
  });
}

describe('POST /api/jobs/<id>/cancel', () => {
  it('cancels a queued job at once', async () => {
    const id = await t.addJob({ issueNumber: 1 });
    t.h.clock = at(5000);
    const answer = await cancel(id, t.bob.cookie);
    expect(answer).toMatchObject({
      status: 200,
      body: {
        id,
        state: 'cancelled',
        finishedAt: at(5000).toISOString(),
        failure: 'Cancelled by Bob',
        cancelRequested: false,
        waitingFor: null,
      },
    });
    expect(await t.stored(id)).toMatchObject({
      cancelRequestedAt: at(5000),
      cancelRequestedBy: t.bob.id,
      cancelReason: null,
    });
  });

  it('asks the runner of a running job, keeping the first request', async () => {
    const id = await t.addJob({ issueNumber: 1, state: 'running' });
    t.h.clock = at(1000);
    expect(await cancel(id)).toMatchObject({
      status: 200,
      body: {
        state: 'running',
        cancelRequested: true,
        finishedAt: null,
        failure: null,
      },
    });
    t.h.clock = at(2000);
    expect(await cancel(id, t.bob.cookie)).toMatchObject({
      status: 200,
      body: { state: 'running', cancelRequested: true },
    });
    expect(await t.stored(id)).toMatchObject({
      state: 'running',
      cancelRequestedAt: at(1000),
      cancelRequestedBy: t.ada.id,
      cancelReason: null,
    });
  });

  it.each(['succeeded', 'failed', 'cancelled'])(
    'refuses a %s job',
    async (state) => {
      const id = await t.addJob({ issueNumber: 1, state, finishedAt: START });
      expect(await cancel(id)).toEqual({
        status: 409,
        body: { error: 'This job has already ended' },
      });
    },
  );

  it('answers Job not found for an unknown job', async () => {
    expect(await cancel(404)).toEqual({
      status: 404,
      body: { error: 'Job not found' },
    });
    expect(await t.send('POST', '/api/jobs/x/cancel', {})).toEqual({
      status: 404,
      body: { error: 'Job not found' },
    });
  });

  it('asks the runner when a runner claimed the job meanwhile', async () => {
    const id = await t.addJob({ issueNumber: 1 });
    let answered: Promise<unknown> = Promise.resolve();
    await t.h.db.transaction(async (tx) => {
      await tx.update(job).set({ state: 'running' }).where(eq(job.id, id));
      answered = cancel(id);
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(await answered).toMatchObject({
      status: 200,
      body: { state: 'running', cancelRequested: true },
    });
    expect(await t.stored(id)).toMatchObject({
      state: 'running',
      finishedAt: null,
      cancelRequestedBy: t.ada.id,
    });
  });

  it('needs a signed-in account', async () => {
    const id = await t.addJob({ issueNumber: 1 });
    expect((await cancel(id, '')).status).toBe(401);
    expect((await t.stored(id))?.state).toBe('queued');
  });
});

describe('POST /api/jobs/<id>/rerun', () => {
  it('queues an ended job again, keeping its creation and runs', async () => {
    await t.issue(SHOP, 1);
    const id = await t.addJob({
      issueNumber: 1,
      state: 'cancelled',
      agent: 'claude-code',
      finishedAt: at(100),
      result: 'Partial',
      failure: 'Cancelled by Bob',
      cancelRequestedAt: at(50),
      cancelRequestedBy: t.bob.id,
      cancelReason: 'Because',
    });
    await t.addRun(id, {
      attempt: 1,
      runnerName: 'old-box',
      endedAt: at(90),
      outcome: 'cancelled',
    });
    t.h.clock = at(10_000);
    const answer = await rerun(id);
    expect(answer).toMatchObject({
      status: 200,
      body: {
        id,
        state: 'queued',
        agent: 'codex',
        createdBy: { id: t.ada.id, name: 'Ada' },
        createdAt: START.toISOString(),
        queuedAt: at(10_000).toISOString(),
        startedAt: null,
        runner: null,
        finishedAt: null,
        result: null,
        failure: null,
        waitingFor: { agent: 'codex' },
      },
    });
    expect(await t.stored(id)).toMatchObject({
      cancelRequestedAt: null,
      cancelRequestedBy: null,
      cancelReason: null,
    });
    const detail = await t.send('GET', `/api/jobs/${String(id)}`);
    expect((detail.body as { runs: unknown[] }).runs).toHaveLength(1);
  });

  it('checks in order: job, ended, collected, open, other job', async () => {
    expect(await rerun(999)).toEqual({
      status: 404,
      body: { error: 'Job not found' },
    });
    const queued = await t.addJob({ issueNumber: 1 });
    expect(await rerun(queued)).toEqual({
      status: 409,
      body: { error: 'This job has not ended' },
    });
    const running = await t.addJob({ issueNumber: 2, state: 'running' });
    expect(await rerun(running)).toEqual({
      status: 409,
      body: { error: 'This job has not ended' },
    });
    const ended = await t.addJob({ issueNumber: 1, state: 'failed' });
    expect(await rerun(ended)).toEqual({
      status: 404,
      body: { error: 'Issue #1 was not collected' },
    });
    await t.issue(SHOP, 1, { state: 'closed' });
    expect(await rerun(ended)).toEqual({
      status: 409,
      body: { error: 'Issue #1 is closed' },
    });
    await t.issue(SHOP, 2);
    const other = await t.addJob({ issueNumber: 2, state: 'succeeded' });
    expect(await rerun(other)).toEqual({
      status: 409,
      body: { error: 'Issue #2 already has a job', jobId: running },
    });
  });

  it('creates one open job when a creation and a Run again race', async () => {
    await t.issue(SHOP, 7);
    const ended = await t.addJob({ issueNumber: 7, state: 'failed' });
    const [created, again] = await Promise.all([
      t.send('POST', '/api/jobs', { body: { project: 'shop', issue: 7 } }),
      rerun(ended),
    ]);
    const open = await t.h.db
      .select({ id: job.id })
      .from(job)
      .where(eq(job.state, 'queued'));
    expect(open).toHaveLength(1);
    const winner = open[0]?.id;
    const conflict = { error: 'Issue #7 already has a job', jobId: winner };
    const rerunWon = winner === ended;
    expect([created.status, again.status]).toEqual(
      rerunWon ? [409, 200] : [201, 409],
    );
    expect(rerunWon ? created.body : again.body).toEqual(conflict);
  });
});

describe('changing a project remote', () => {
  it('cancels its queued jobs and asks the runner of its running ones', async () => {
    const queued = await t.addJob({ issueNumber: 1 });
    const running = await t.addJob({
      issueNumber: 2,
      state: 'running',
      cancelRequestedAt: at(10),
      cancelRequestedBy: t.ada.id,
    });
    const ended = await t.addJob({
      issueNumber: 3,
      state: 'failed',
      failure: 'Exit 1',
    });
    const other = await t.addJob({ projectId: t.storeId, issueNumber: 1 });
    t.h.clock = at(60_000);
    const answer = await t.send(
      'PATCH',
      `/api/admin/projects/${String(t.shopId)}`,
      {
        body: { remote: 'https://github.com/owner/new-shop' },
        cookie: t.bob.cookie,
      },
    );
    expect(answer.status).toBe(200);
    expect(await t.stored(queued)).toMatchObject({
      state: 'cancelled',
      finishedAt: at(60_000),
      failure: "The project's remote changed",
      cancelReason: null,
    });
    expect(await t.stored(running)).toMatchObject({
      state: 'running',
      cancelRequestedAt: at(60_000),
      cancelRequestedBy: null,
      cancelReason: "The project's remote changed",
      finishedAt: null,
    });
    expect(await t.stored(ended)).toMatchObject({
      state: 'failed',
      failure: 'Exit 1',
    });
    expect(await t.stored(other)).toMatchObject({ state: 'queued' });
  });

  it('leaves the jobs alone when only the name changes or the remote stays', async () => {
    const queued = await t.addJob({ issueNumber: 1 });
    for (const body of [{ name: 'Shop' }, { remote: `https://${SHOP}` }]) {
      const answer = await t.send(
        'PATCH',
        `/api/admin/projects/${String(t.shopId)}`,
        {
          body,
          cookie: t.bob.cookie,
        },
      );
      expect(answer.status).toBe(200);
    }
    expect(await t.stored(queued)).toMatchObject({
      state: 'queued',
      failure: null,
    });
  });

  it('takes the agent of the project again on Run again', async () => {
    await t.issue(SHOP, 1);
    const id = await t.addJob({
      issueNumber: 1,
      state: 'failed',
      agent: 'codex',
    });
    await t.h.db
      .update(gitHostProject)
      .set({ agent: 'gemini-cli' })
      .where(eq(gitHostProject.remote, SHOP));
    expect(await rerun(id)).toMatchObject({
      status: 200,
      body: { agent: 'gemini-cli' },
    });
  });
});
