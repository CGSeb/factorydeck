import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job, project, trackerConnection } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();
const SITE = 'https://acme.atlassian.net';

const WAITING_JIRA = {
  agent: null,
  labels: [],
  project: false,
  tracker: 'jira',
};

async function onJira(projectId: number, key: string | null = null) {
  const [connection] = await t.h.db
    .insert(trackerConnection)
    .values({
      kind: 'jira',
      name: 'Acme Jira',
      site: SITE,
      defaultScope: 'ABC',
      email: 'bot@example.test',
      tokenCiphertext: 'v1:unused',
      tokenSetAt: START,
      createdAt: START,
    })
    .returning({ id: trackerConnection.id });
  await t.h.db
    .update(project)
    .set({ trackerConnectionId: connection?.id ?? null, trackerTeam: key })
    .where(eq(project.id, projectId));
}

async function keyJob(
  projectId: number,
  reference: string,
  queuedAt: Date,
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
      queuedAt,
    })
    .returning({ id: job.id });
  if (created === undefined) throw new Error('Job not created');
  return created.id;
}

function claimed(answer: { status: number; body: unknown }) {
  return (
    answer.body as {
      run?: { jobId: number; tracker: unknown };
    } | null
  )?.run;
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

describe('claiming the jobs of a Jira project', () => {
  it('gives a Jira job to a runner with jira, with the connection site and the default key', async () => {
    await onJira(t.storeId);
    const jiraJob = await keyJob(t.storeId, 'ABC-45', at(1_000));
    const { token, instance } = await t.runner('laptop', {
      trackers: ['jira'],
    });
    expect(claimed(await t.claim(token, { instance }))).toMatchObject({
      jobId: jiraJob,
      reference: 'ABC-45',
      tracker: { kind: 'jira', site: SITE, team: 'ABC' },
    });
  });

  it("answers the project's own Jira project key when it has one", async () => {
    await onJira(t.storeId, 'OPS');
    await keyJob(t.storeId, 'OPS-3', at(1_000));
    const { token, instance } = await t.runner('laptop', {
      trackers: ['jira', 'linear'],
    });
    expect(claimed(await t.claim(token, { instance }))?.tracker).toEqual({
      kind: 'jira',
      site: SITE,
      team: 'OPS',
    });
  });

  it.each([
    ['only linear', ['linear']],
    ['no tracker', []],
  ])(
    'skips a Jira job for a runner with %s, taking a younger git host job past it',
    async (_, trackers) => {
      await onJira(t.storeId);
      const jiraJob = await keyJob(t.storeId, 'ABC-45', at(1_000));
      const younger = await t.addJob({ issueNumber: 12, queuedAt: at(2_000) });
      const other = await t.runner('other', { trackers, slots: 2 });
      expect(
        claimed(await t.claim(other.token, { instance: other.instance })),
      ).toMatchObject({ jobId: younger, tracker: null });
      expect(
        (await t.claim(other.token, { instance: other.instance })).status,
      ).toBe(204);
      expect((await t.stored(jiraJob))?.state).toBe('queued');
    },
  );

  it('never gives a Jira job to an older runner whose heartbeat has no trackers', async () => {
    await onJira(t.storeId);
    await keyJob(t.storeId, 'ABC-45', at(1_000));
    const old = await t.runner('old');
    expect((await t.claim(old.token, { instance: old.instance })).status).toBe(
      204,
    );
  });
});

describe('waitingFor a runner with a Jira API token', () => {
  it('names jira when no online runner has jira, in the list and the job', async () => {
    await onJira(t.storeId);
    const jiraJob = await keyJob(t.storeId, 'ABC-45', at(1_000));
    await t.runner('plain', { trackers: [] });
    expect(await waiting(jiraJob)).toEqual(WAITING_JIRA);
    expect(await listedWaiting(jiraJob)).toEqual(WAITING_JIRA);
    await t.runner('jira', { trackers: ['jira'] });
    expect(await waiting(jiraJob)).toBeNull();
  });

  it('names jira when the only runner has only linear', async () => {
    await onJira(t.storeId);
    const jiraJob = await keyJob(t.storeId, 'ABC-45', at(1_000));
    await t.runner('linear', { trackers: ['linear'] });
    expect(await waiting(jiraJob)).toEqual(WAITING_JIRA);
  });

  it('names the labels when a runner with jira lacks a label', async () => {
    await onJira(t.storeId);
    const jiraJob = await keyJob(t.storeId, 'ABC-45', at(1_000), ['gpu']);
    await t.runner('plain', { trackers: [], labels: ['gpu'] });
    await t.runner('jira', { trackers: ['jira'] });
    expect(await waiting(jiraJob)).toEqual({
      agent: null,
      labels: ['gpu'],
      project: false,
      tracker: null,
    });
  });

  it('shows the warning of a Jira project no online runner has jira for', async () => {
    await onJira(t.storeId);
    await t.runner('linear', { trackers: ['linear'] });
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
    ).toEqual(WAITING_JIRA);
    expect(
      listed.find((item) => item.slug === 'shop')?.automation.waitingFor,
    ).toMatchObject({ project: false, tracker: null });
    await t.runner('jira', { trackers: ['jira'] });
    expect(
      (await projects()).find((item) => item.slug === 'store')?.automation
        .waitingFor,
    ).toBeNull();
  });
});
