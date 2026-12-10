import { describe, expect, it } from 'vitest';
import { job } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { bearer, cliClient } from '../test/cli-client.ts';
import { addKeyIssue } from '../test/key-issue.ts';
import {
  SHOP,
  STORE,
  jobsTest,
  removeProjectOnNextJobWrite,
} from '../test/jobs.ts';

const t = jobsTest({ fresh: true });

async function jobCount(): Promise<number> {
  return (await t.h.db.select({ id: job.id }).from(job)).length;
}

describe('POST /api/jobs', () => {
  it('queues a job for an open collected issue with the project agent', async () => {
    await t.issue(SHOP, 12, { title: 'Add a filter' });
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 12, shiny: true },
    });
    expect(answer.status).toBe(201);
    expect(answer.body).toEqual({
      id: expect.any(Number) as number,
      project: 'shop',
      projectName: 'shop',
      issue: { number: 12, reference: '12', title: 'Add a filter' },
      issueKind: 'feature',
      agent: 'codex',
      kind: 'build',
      runsOn: [],
      auto: false,
      commentUrl: null,
      pullRequest: null,
      state: 'queued',
      createdBy: { id: t.ada.id, name: 'Ada' },
      createdAt: START.toISOString(),
      queuedAt: START.toISOString(),
      startedAt: null,
      finishedAt: null,
      runner: null,
      result: null,
      failure: null,
      cancelRequested: false,
      waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
      waitingOn: [],
      waitingOnReferences: [],
      lastAction: null,
      pausedUntil: null,
      model: null,
      effort: null,
    });
    expect(await t.stored((answer.body as { id: number }).id)).toMatchObject({
      projectId: t.shopId,
      issueRef: '12',
      createdBy: t.ada.id,
      cancelRequestedAt: null,
    });
  });

  it('takes claude-code for a project whose remote was never collected', async () => {
    await t.issue(STORE, 3);
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'store', issue: 3 },
      cookie: t.bob.cookie,
    });
    expect(answer).toMatchObject({
      status: 201,
      body: { agent: 'claude-code', createdBy: { id: t.bob.id, name: 'Bob' } },
    });
  });

  it.each([
    [{}, 'project'],
    [{ project: '', issue: 1 }, 'project'],
    [{ project: 7, issue: 1 }, 'project'],
    ['not json', 'project'],
    [[{ project: 'shop', issue: 1 }], 'project'],
    [{ project: 'shop' }, 'issue'],
    [{ project: 'shop', issue: 12.5 }, 'issue'],
    [{ project: 'shop', issue: '012' }, 'issue'],
    [{ project: 'shop', issue: ' 12' }, 'issue'],
    [{ project: 'shop', issue: '12 ' }, 'issue'],
    [{ project: 'shop', issue: 'eng-12' }, 'issue'],
    [{ project: 'shop', issue: '#12' }, 'issue'],
    [{ project: 'shop', issue: '' }, 'issue'],
    [{ project: 'shop', issue: null }, 'issue'],
    [{ project: 'shop', issue: true }, 'issue'],
    [{ project: 'shop', issue: 0 }, 'issue'],
    [{ project: 'shop', issue: -3 }, 'issue'],
    [{ project: 'shop', issue: 2_147_483_648 }, 'issue'],
    [{ project: 'nowhere', issue: 0 }, 'issue'],
  ])('refuses %j on %s', async (body, field) => {
    await t.issue(SHOP, 12);
    const answer = await t.send('POST', '/api/jobs', { body });
    expect(answer).toEqual({
      status: 400,
      body:
        field === 'project'
          ? { error: 'Project is required', field }
          : { error: 'Issue must be a positive whole number', field },
    });
    expect(await jobCount()).toBe(0);
  });

  it('takes a number reference string as the number', async () => {
    await t.issue(SHOP, 12, { title: 'Add a filter' });
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: '12' },
    });
    expect(answer).toMatchObject({
      status: 201,
      body: { issue: { number: 12, reference: '12', title: 'Add a filter' } },
    });
    expect((await t.h.db.select().from(job))[0]?.issueRef).toBe('12');
  });

  it('queues a collected key reference as its key', async () => {
    await addKeyIssue(t.h.db, SHOP, 'ENG-123');
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 'ENG-123' },
    });
    expect(answer).toMatchObject({
      status: 201,
      body: { issue: { number: null, reference: 'ENG-123' } },
    });
    expect((await t.h.db.select().from(job))[0]?.issueRef).toBe('ENG-123');
  });

  it('answers not collected for a key reference that was not collected', async () => {
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 'ENG-124' },
    });
    expect(answer).toEqual({
      status: 404,
      body: { error: 'Issue ENG-124 was not collected' },
    });
    expect(await jobCount()).toBe(0);
  });

  it('accepts the largest issue number when it was collected', async () => {
    await t.issue(SHOP, 2_147_483_647);
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 2_147_483_647 },
    });
    expect(answer.status).toBe(201);
  });

  it.each(['Shop', ' shop', 'nowhere'])(
    'answers Project not found for the slug %j',
    async (slug) => {
      const answer = await t.send('POST', '/api/jobs', {
        body: { project: slug, issue: 1 },
      });
      expect(answer).toEqual({
        status: 404,
        body: { error: 'Project not found' },
      });
    },
  );

  it('answers not collected for an issue of another project or none', async () => {
    await t.issue(STORE, 5);
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 5 },
    });
    expect(answer).toEqual({
      status: 404,
      body: { error: 'Issue #5 was not collected' },
    });
    expect(await jobCount()).toBe(0);
  });

  it('refuses a closed issue', async () => {
    await t.issue(SHOP, 8, { state: 'closed' });
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 8 },
    });
    expect(answer).toEqual({
      status: 409,
      body: { error: 'Issue #8 is closed' },
    });
  });

  it.each(['queued', 'running'])(
    'refuses an issue with a %s job and names it',
    async (state) => {
      await t.issue(SHOP, 9);
      const open = await t.addJob({ issueNumber: 9, state });
      const answer = await t.send('POST', '/api/jobs', {
        body: { project: 'shop', issue: 9 },
      });
      expect(answer).toEqual({
        status: 409,
        body: { error: 'Issue #9 already has a job', jobId: open },
      });
      expect(await jobCount()).toBe(1);
    },
  );

  it('queues an issue again once its jobs have ended', async () => {
    await t.issue(SHOP, 9);
    await t.addJob({ issueNumber: 9, state: 'failed', finishedAt: START });
    const answer = await t.send('POST', '/api/jobs', {
      body: { project: 'shop', issue: 9 },
    });
    expect(answer.status).toBe(201);
  });

  it('creates one job when two requests race on one issue', async () => {
    await t.issue(SHOP, 4);
    const answers = await Promise.all(
      [0, 1, 2].map(() =>
        t.send('POST', '/api/jobs', { body: { project: 'shop', issue: 4 } }),
      ),
    );
    const created = answers.filter((answer) => answer.status === 201);
    expect(created).toHaveLength(1);
    const [stored] = await t.h.db.select({ id: job.id }).from(job);
    const id = stored?.id;
    expect(created[0]?.body).toMatchObject({ id });
    expect(answers.filter((answer) => answer.status !== 201)).toEqual([
      { status: 409, body: { error: 'Issue #4 already has a job', jobId: id } },
      { status: 409, body: { error: 'Issue #4 already has a job', jobId: id } },
    ]);
    expect(await jobCount()).toBe(1);
  });

  it('answers the shared checks first', async () => {
    expect(
      await t.send('POST', '/api/jobs', {
        body: { project: 'shop', issue: 1 },
        cookie: null,
      }),
    ).toEqual({ status: 401, body: { error: 'Not signed in' } });
    const response = await t.h.app().request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', cookie: t.ada.cookie },
      body: 'x',
    });
    expect(response.status).toBe(415);
    const big = await t.h.app().request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: t.ada.cookie },
      body: JSON.stringify({ project: 'x'.repeat(1024 * 1024) }),
    });
    expect(big.status).toBe(413);
    const down = await t.h.app(false).request('/api/jobs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: t.ada.cookie },
      body: '{}',
    });
    expect(down.status).toBe(503);
    expect(await jobCount()).toBe(0);
  });

  it('counts a CLI token for nothing', async () => {
    await t.issue(SHOP, 1);
    const token = await cliClient(() => t.h).connect(t.ada.cookie);
    const response = await t.h.app().request('/api/jobs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...bearer(token),
      },
      body: JSON.stringify({ project: 'shop', issue: 1 }),
    });
    expect(response.status).toBe(401);
  });
});

describe('POST /api/jobs when the project goes as the job is written', () => {
  it('answers Project not found', async () => {
    await t.issue(SHOP, 1);
    await removeProjectOnNextJobWrite(t.h);
    expect(
      await t.send('POST', '/api/jobs', {
        body: { project: 'shop', issue: 1 },
      }),
    ).toEqual({ status: 404, body: { error: 'Project not found' } });
    expect(await jobCount()).toBe(0);
  });
});
