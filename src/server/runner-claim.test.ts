import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { jobRun, runner } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { bearer } from '../test/cli-client.ts';
import { STORE, at } from '../test/jobs.ts';
import { CLAIM_PATH, runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const LEASE = at(10 * 60_000);

describe('POST /api/cli/runner/claim', () => {
  it('takes the oldest queued job of its agents and answers the run', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 7, queuedAt: at(2_000) });
    const oldest = await t.addJob({
      issueNumber: 3,
      queuedAt: at(1_000),
      model: 'claude-opus-5-5',
      effort: 'high',
    });
    await t.addRun(oldest, {
      attempt: 1,
      endedAt: START,
      outcome: 'failed',
    });
    await t.addJob({ issueNumber: 1, agent: 'codex', queuedAt: START });
    t.cli.later(5_000);
    const answer = await t.claim(token, { instance, unknown: true });
    const runs = await t.h.db
      .select()
      .from(jobRun)
      .where(eq(jobRun.jobId, oldest))
      .orderBy(jobRun.attempt);
    const created = runs[1];
    expect(answer).toEqual({
      status: 200,
      body: {
        run: {
          id: created?.id,
          jobId: oldest,
          attempt: 2,
          project: { slug: 'shop', remote: 'github.com/owner/shop' },
          issue: 3,
          reference: '3',
          agent: 'claude-code',
          kind: 'build',
          commentUrl: null,
          pullRequest: null,
          issueKind: null,
          model: 'claude-opus-5-5',
          effort: 'high',
          roleAgents: [],
          tracker: null,
        },
      },
    });
    expect(created).toMatchObject({
      runnerName: 'laptop',
      startedAt: at(5_000),
      leaseExpiresAt: at(5_000 + 10 * 60_000),
      endedAt: null,
    });
    expect((await t.stored(oldest))?.state).toBe('running');
  });

  it('answers a null model and effort for a job that has none', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 3 });
    const answer = await t.claim(token, { instance });
    expect(answer).toMatchObject({
      status: 200,
      body: { run: { issue: 3, model: null, effort: null } },
    });
  });

  it('answers 204 when its slots are full or nothing matches', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 1 });
    await t.addJob({ issueNumber: 1 });
    await t.addJob({ issueNumber: 2 });
    await t.addJob({ issueNumber: 3, agent: 'codex' });
    expect((await t.claim(token, { instance })).status).toBe(200);
    expect(await t.claim(token, { instance })).toEqual({
      status: 204,
      body: null,
    });
    const idle = await t.runner('box', { agents: ['gemini-cli'] });
    expect(
      (await t.claim(idle.token, { instance: idle.instance })).status,
    ).toBe(204);
    const none = await t.runner('bare', { agents: [] });
    expect(
      (await t.claim(none.token, { instance: none.instance })).status,
    ).toBe(204);
  });

  it('skips the projects it excludes, by exact slug', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 1, queuedAt: START });
    await t.addJob({
      issueNumber: 2,
      projectId: t.storeId,
      queuedAt: at(1_000),
    });
    const answer = await t.claim(token, {
      instance,
      exclude: ['shop', 'Store', 'unknown'],
    });
    expect(answer.body).toMatchObject({
      run: { project: { slug: 'store', remote: STORE }, issue: 2 },
    });
    expect(
      (await t.claim(token, { instance, exclude: ['store', 'shop'] })).status,
    ).toBe(204);
  });

  it('takes a queued job whatever the state of its issue', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.issue('github.com/owner/shop', 4, { state: 'closed' });
    await t.addJob({ issueNumber: 4 });
    await t.addJob({ issueNumber: 5, projectId: t.storeId });
    expect((await t.claim(token, { instance })).status).toBe(200);
    expect((await t.claim(token, { instance })).status).toBe(200);
  });

  it('lets a not-responding runner claim and does not count as a sign of life', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 1 });
    t.cli.later(5 * 60_000);
    expect((await t.claim(token, { instance })).status).toBe(200);
    const [row] = await t.h.db.select({ seen: runner.lastSeenAt }).from(runner);
    expect(row?.seen).toEqual(START);
  });

  it('never gives one job to two runners claiming together', async () => {
    const one = await t.runner('one');
    const two = await t.runner('two');
    const id = await t.addJob({ issueNumber: 1 });
    const answers = await Promise.all([
      t.claim(one.token, { instance: one.instance }),
      t.claim(two.token, { instance: two.instance }),
    ]);
    expect(
      answers.map((answer) => answer.status).toSorted((a, b) => a - b),
    ).toEqual([200, 204]);
    const runs = await t.h.db.select().from(jobRun).where(eq(jobRun.jobId, id));
    expect(runs).toHaveLength(1);
  });

  it('never runs more than its slots, even claiming several times at once', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 2 });
    for (const issueNumber of [1, 2, 3, 4, 5]) {
      await t.addJob({ issueNumber });
    }
    const answers = await Promise.all(
      [1, 2, 3, 4, 5].map(() => t.claim(token, { instance })),
    );
    expect(answers.filter((answer) => answer.status === 200)).toHaveLength(2);
    expect(answers.filter((answer) => answer.status === 204)).toHaveLength(3);
  });

  it('checks the body, then the runner, in order', async () => {
    const { token, instance } = await t.runner('laptop');
    const noRunner = await t.cli.connect(t.ada.cookie, 'fresh');
    const badInstance = {
      error: 'Instance must be 16 to 64 letters, digits, - or _',
      field: 'instance',
    };
    const badExclude = {
      error: 'Exclude must be a list of project slugs',
      field: 'exclude',
    };
    expect(await t.claim(noRunner, { instance: 'short' })).toEqual({
      status: 400,
      body: badInstance,
    });
    expect(await t.claim(noRunner, {})).toEqual({
      status: 400,
      body: badInstance,
    });
    for (const exclude of [
      'shop',
      null,
      [1],
      Array.from({ length: 17 }, (_, i) => `p${String(i)}`),
    ]) {
      expect(await t.claim(noRunner, { instance, exclude })).toEqual({
        status: 400,
        body: badExclude,
      });
    }
    expect(await t.claim(noRunner, { instance })).toEqual({
      status: 409,
      body: { error: 'Send a heartbeat first' },
    });
    expect(await t.claim(token, { instance: 'another-instance-0001' })).toEqual(
      {
        status: 409,
        body: { error: 'This runner was restarted elsewhere' },
      },
    );
    expect(
      (
        await t.claim(token, {
          instance,
          exclude: Array.from({ length: 16 }, (_, i) => `p${String(i)}`),
        })
      ).status,
    ).toBe(204);
  });

  it('answers the shared refusals first', async () => {
    const { token, instance } = await t.runner('laptop');
    expect(await t.claim('wrong', { instance: 'short' })).toEqual({
      status: 401,
      body: { error: 'Run factorydeck login' },
    });
    const notJson = await t.h.app().request(CLAIM_PATH, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', ...bearer('wrong') },
      body: 'x',
    });
    expect(notJson.status).toBe(415);
    const tooLarge = await t.cli.post(
      CLAIM_PATH,
      { instance, padding: 'x'.repeat(1024 * 1024) },
      bearer('wrong'),
    );
    expect(tooLarge.status).toBe(413);
    const down = await t.h.app(false).request(CLAIM_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...bearer(token) },
      body: JSON.stringify({ instance }),
    });
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });

  it('keeps a lease of ten minutes from the claim', async () => {
    const { token, instance } = await t.runner('laptop');
    await t.addJob({ issueNumber: 1 });
    const answer = await t.claim(token, { instance });
    const id = (answer.body as { run: { id: number } }).run.id;
    expect((await t.run(id))?.leaseExpiresAt).toEqual(LEASE);
  });
});
