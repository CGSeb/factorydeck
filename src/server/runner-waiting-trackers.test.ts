import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job, project, trackerConnection } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();

const WAITING_LINEAR = {
  agent: null,
  labels: [],
  project: false,
  tracker: 'linear',
};

async function onLinear(projectId: number): Promise<void> {
  const [connection] = await t.h.db
    .insert(trackerConnection)
    .values({
      kind: 'linear',
      name: 'Example Linear',
      site: 'example',
      defaultScope: 'ENG',
      tokenCiphertext: 'v1:unused',
      tokenSetAt: START,
      createdAt: START,
    })
    .returning({ id: trackerConnection.id });
  await t.h.db
    .update(project)
    .set({ trackerConnectionId: connection?.id ?? null })
    .where(eq(project.id, projectId));
}

async function keyJob(
  projectId: number,
  reference: string,
  runsOn: string[] = [],
): Promise<number> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId,
      issueRef: reference,
      agent: 'claude-code',
      runsOn,
      state: 'queued',
      createdAt: START,
      queuedAt: at(1_000),
    })
    .returning({ id: job.id });
  if (created === undefined) throw new Error('Job not created');
  return created.id;
}

async function waiting(id: number): Promise<unknown> {
  const answer = (await t.send('GET', `/api/jobs/${String(id)}`)).body as {
    job: { waitingFor: unknown };
  };
  return answer.job.waitingFor;
}

async function listedWaiting(id: number): Promise<unknown> {
  const answer = (await t.send('GET', '/api/jobs')).body as {
    jobs: { id: number; waitingFor: unknown }[];
  };
  return answer.jobs.find((item) => item.id === id)?.waitingFor;
}

describe('waitingFor a runner with the tracker of the project', () => {
  it('names the tracker when no online runner holds its key, in the list and the job', async () => {
    await onLinear(t.storeId);
    const linearJob = await keyJob(t.storeId, 'ENG-7');
    await t.runner('plain', { trackers: [] });
    expect(await waiting(linearJob)).toEqual(WAITING_LINEAR);
    expect(await listedWaiting(linearJob)).toEqual(WAITING_LINEAR);
    await t.runner('keyed', { trackers: ['linear'] });
    expect(await waiting(linearJob)).toBeNull();
  });

  it('names the labels when a runner holds the key but lacks a label', async () => {
    await onLinear(t.storeId);
    const linearJob = await keyJob(t.storeId, 'ENG-7', ['gpu']);
    await t.runner('plain', { trackers: [], labels: ['gpu'] });
    await t.runner('keyed', { trackers: ['linear'] });
    expect(await waiting(linearJob)).toEqual({
      agent: null,
      labels: ['gpu'],
      project: false,
      tracker: null,
    });
  });

  it('names the agent first, without any runner', async () => {
    await onLinear(t.storeId);
    const linearJob = await keyJob(t.storeId, 'ENG-7');
    expect(await waiting(linearJob)).toEqual({
      agent: 'claude-code',
      labels: [],
      project: false,
      tracker: null,
    });
  });

  it('never waits for a tracker on a git host job', async () => {
    await onLinear(t.storeId);
    const gitHostJob = await t.addJob({ issueNumber: 3 });
    await t.runner('plain', { trackers: [] });
    expect(await waiting(gitHostJob)).toBeNull();
  });

  it('shows the warning of a Linear project no online runner holds the key of', async () => {
    await onLinear(t.storeId);
    await t.runner('plain', { trackers: [] });
    const projects = async () =>
      (
        (await t.send('GET', '/api/admin/projects', { cookie: t.bob.cookie }))
          .body as {
          projects: { slug: string; automation: { waitingFor: unknown } }[];
        }
      ).projects;
    const listed = await projects();
    expect(
      listed.find((item) => item.slug === 'store')?.automation.waitingFor,
    ).toEqual(WAITING_LINEAR);
    expect(
      listed.find((item) => item.slug === 'shop')?.automation.waitingFor,
    ).toMatchObject({ project: false, tracker: null });
    await t.runner('keyed', { trackers: ['linear'] });
    expect(
      (await projects()).find((item) => item.slug === 'store')?.automation
        .waitingFor,
    ).toBeNull();
  });
});

describe('the trackers of GET /api/runners', () => {
  it('lists the stored trackers of each runner, sorted, and none as []', async () => {
    await t.runner('keyed', { trackers: ['linear', 'jira'] });
    await t.runner('plain', { trackers: [] });
    const answer = (
      await t.send('GET', '/api/runners', { cookie: t.bob.cookie })
    ).body as { runners: { name: string; trackers: unknown }[] };
    expect(
      answer.runners.map(({ name, trackers }) => ({ name, trackers })),
    ).toEqual([
      { name: 'keyed', trackers: ['jira', 'linear'] },
      { name: 'plain', trackers: [] },
    ]);
  });
});
