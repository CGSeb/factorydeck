import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job, project, runner } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { SHOP, STORE, at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();
const COMMENT = 'https://github.com/owner/shop/issues/5#issuecomment-1';

async function withBugLabel(label: string): Promise<void> {
  await t.h.db
    .update(gitHostProject)
    .set({ bugLabel: label })
    .where(eq(gitHostProject.remote, SHOP));
}

async function withRunnerLabels(id: number, labels: string[]): Promise<void> {
  await t.h.db
    .update(project)
    .set({ runnerLabels: labels })
    .where(eq(project.id, id));
}

async function created(issue: number, body: Record<string, unknown> = {}) {
  const answer = await t.send('POST', '/api/jobs', {
    body: { project: 'shop', issue, ...body },
  });
  expect(answer.status).toBe(201);
  return answer.body as { id: number } & Record<string, unknown>;
}

async function jobOf(id: number): Promise<Record<string, unknown>> {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  return (answer.body as { job: Record<string, unknown> }).job;
}

describe('the kind of a job at creation', () => {
  it('fixes a bug and builds a feature, by the issue labels and the project bug label', async () => {
    await withBugLabel('bug');
    await t.issue(SHOP, 1, { labels: ['spec'] });
    await t.issue(SHOP, 2, { labels: ['spec', ' BUG '] });
    expect(await created(1)).toMatchObject({ kind: 'build' });
    expect(await created(2)).toMatchObject({ kind: 'fix' });
  });

  it('builds when the project has no bug label', async () => {
    await t.issue(SHOP, 3, { labels: ['bug'] });
    await t.issue(STORE, 4, { labels: ['bug'] });
    expect(await created(3)).toMatchObject({ kind: 'build' });
    const store = await t.send('POST', '/api/jobs', {
      body: { project: 'store', issue: 4 },
    });
    expect(store.body).toMatchObject({ kind: 'build' });
  });

  it('takes no kind, comment, pull request or automatic flag from the request', async () => {
    await t.issue(SHOP, 5);
    const answer = await created(5, {
      kind: 'changes',
      commentUrl: COMMENT,
      pullRequest: 4,
      auto: true,
      runsOn: ['gpu'],
    });
    expect(answer).toMatchObject({
      kind: 'build',
      commentUrl: null,
      pullRequest: null,
      auto: false,
      runsOn: [],
    });
  });

  it('copies the runner labels of the project into the job', async () => {
    await withRunnerLabels(t.shopId, ['gpu', 'linux']);
    await t.issue(SHOP, 6);
    const answer = await created(6);
    expect(answer).toMatchObject({ runsOn: ['gpu', 'linux'] });
    expect((await t.stored(answer.id))?.runsOn).toEqual(['gpu', 'linux']);
  });
});

describe('Run again', () => {
  it('keeps the kind, the comment, the pull request and the automatic flag, and copies the runner labels again', async () => {
    await t.issue(SHOP, 7);
    const id = await t.addJob({
      issueNumber: 7,
      state: 'failed',
      kind: 'changes',
      commentUrl: COMMENT,
      pullRequest: 12,
      auto: true,
      createdBy: null,
      runsOn: ['old'],
      finishedAt: at(10),
    });
    await withRunnerLabels(t.shopId, ['arm', 'gpu']);
    const answer = await t.send('POST', `/api/jobs/${String(id)}/rerun`, {
      body: { kind: 'build' },
    });
    expect(answer).toMatchObject({
      status: 200,
      body: {
        kind: 'changes',
        commentUrl: COMMENT,
        pullRequest: 12,
        auto: true,
        createdBy: null,
        runsOn: ['arm', 'gpu'],
      },
    });
  });
});

describe('a change of the runner labels of a project', () => {
  it('changes no job already queued', async () => {
    await withRunnerLabels(t.shopId, ['gpu']);
    await t.issue(SHOP, 8);
    const { id } = await created(8);
    await withRunnerLabels(t.shopId, ['linux']);
    expect((await t.stored(id))?.runsOn).toEqual(['gpu']);
    expect(await jobOf(id)).toMatchObject({ runsOn: ['gpu'] });
  });
});

describe('the new fields of a job answer', () => {
  it('are in the list and the detail', async () => {
    const id = await t.addJob({
      issueNumber: 9,
      kind: 'answer',
      commentUrl: COMMENT,
      runsOn: ['gpu'],
      auto: true,
    });
    const fields = {
      id,
      kind: 'answer',
      runsOn: ['gpu'],
      auto: true,
      commentUrl: COMMENT,
      pullRequest: null,
    };
    expect(await jobOf(id)).toMatchObject(fields);
    const list = await t.send('GET', '/api/jobs');
    expect((list.body as { jobs: unknown[] }).jobs).toEqual([
      expect.objectContaining(fields),
    ]);
  });
});

describe('waitingFor', () => {
  async function addRunner(name: string, agents: string[], labels: string[]) {
    await t.addRunner(name, agents, START);
    await t.h.db.update(runner).set({ labels }).where(eq(runner.name, name));
  }

  it('names the agent first, then the labels the closest runner misses', async () => {
    const id = await t.addJob({
      issueNumber: 10,
      agent: 'codex',
      runsOn: ['gpu', 'linux', 'big'],
    });
    await addRunner('claude-box', ['claude-code'], ['big', 'gpu', 'linux']);
    expect(await jobOf(id)).toMatchObject({
      waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
    });
    await addRunner('bare-box', ['codex'], []);
    expect(await jobOf(id)).toMatchObject({
      waitingFor: {
        agent: null,
        labels: ['big', 'gpu', 'linux'],
        project: false,
        tracker: null,
      },
    });
    await addRunner('gpu-box', ['codex'], ['gpu']);
    await addRunner('linux-box', ['codex'], ['linux']);
    expect(await jobOf(id)).toMatchObject({
      waitingFor: {
        agent: null,
        labels: ['big', 'linux'],
        project: false,
        tracker: null,
      },
    });
    await addRunner('full-box', ['codex'], ['big', 'gpu', 'linux', 'x']);
    expect(await jobOf(id)).toMatchObject({ waitingFor: null });
  });

  it('waits for the saved role agents of a queued job, not the current ones of its project', async () => {
    const id = await t.addJob({
      issueNumber: 12,
      agent: 'claude-code',
      roleAgents: ['claude-code', 'codex'],
    });
    await t.h.db
      .update(gitHostProject)
      .set({ agent: 'claude-code', roleAgents: [] })
      .where(eq(gitHostProject.remote, SHOP));
    await addRunner('claude-box', ['claude-code'], []);
    await addRunner('codex-box', ['codex'], []);
    expect(await jobOf(id)).toMatchObject({
      waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
    });
    await addRunner('dual-box', ['codex', 'claude-code'], []);
    expect(await jobOf(id)).toMatchObject({ waitingFor: null });
  });

  it('is null for a job without labels once a runner reports its agent', async () => {
    const id = await t.addJob({ issueNumber: 11, agent: 'codex' });
    await addRunner('codex-box', ['codex'], ['gpu']);
    expect(await jobOf(id)).toMatchObject({ waitingFor: null });
    const stored = await t.h.db.select({ kind: job.kind }).from(job);
    expect(stored).toEqual([{ kind: 'build' }]);
  });
});
