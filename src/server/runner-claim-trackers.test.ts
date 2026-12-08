import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { job, project, trackerConnection } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { at } from '../test/jobs.ts';
import { runnerRunsTest } from '../test/runner-runs.ts';

const t = runnerRunsTest();

async function onLinear(projectId: number, team: string | null = null) {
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
    .set({ trackerConnectionId: connection?.id ?? null, trackerTeam: team })
    .where(eq(project.id, projectId));
}

async function keyJob(
  projectId: number,
  reference: string,
  queuedAt: Date,
): Promise<number> {
  const [created] = await t.h.db
    .insert(job)
    .values({
      projectId,
      issueRef: reference,
      agent: 'claude-code',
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

describe('claiming the jobs of a Linear project', () => {
  it('gives a Linear job to a runner with linear, with the connection site and the default team', async () => {
    await onLinear(t.storeId);
    const linearJob = await keyJob(t.storeId, 'ENG-7', at(1_000));
    const { token, instance } = await t.runner('laptop', {
      trackers: ['linear'],
    });
    expect(claimed(await t.claim(token, { instance }))).toMatchObject({
      jobId: linearJob,
      reference: 'ENG-7',
      tracker: { kind: 'linear', site: 'example', team: 'ENG' },
    });
  });

  it("answers the project's own team when it has one", async () => {
    await onLinear(t.storeId, 'OPS');
    await keyJob(t.storeId, 'OPS-3', at(1_000));
    const { token, instance } = await t.runner('laptop', {
      trackers: ['linear'],
    });
    expect(claimed(await t.claim(token, { instance }))?.tracker).toEqual({
      kind: 'linear',
      site: 'example',
      team: 'OPS',
    });
  });

  it('skips a Linear job for a runner without linear, taking a younger git host job past it', async () => {
    await onLinear(t.storeId);
    const linearJob = await keyJob(t.storeId, 'ENG-7', at(1_000));
    const younger = await t.addJob({ issueNumber: 12, queuedAt: at(2_000) });
    const plain = await t.runner('plain', { trackers: [], slots: 2 });
    expect(
      claimed(await t.claim(plain.token, { instance: plain.instance })),
    ).toMatchObject({ jobId: younger, tracker: null });
    expect(
      (await t.claim(plain.token, { instance: plain.instance })).status,
    ).toBe(204);
    expect((await t.stored(linearJob))?.state).toBe('queued');
  });

  it('never gives a Linear job to an older runner whose heartbeat has no trackers', async () => {
    await onLinear(t.storeId);
    await keyJob(t.storeId, 'ENG-7', at(1_000));
    const old = await t.runner('old');
    expect((await t.claim(old.token, { instance: old.instance })).status).toBe(
      204,
    );
  });

  it('gives no Linear job to a runner with only another tracker', async () => {
    await onLinear(t.storeId);
    await keyJob(t.storeId, 'ENG-7', at(1_000));
    const jira = await t.runner('jira', { trackers: ['jira'] });
    expect(
      (await t.claim(jira.token, { instance: jira.instance })).status,
    ).toBe(204);
  });

  it('gives git host jobs whatever the trackers, with a null tracker', async () => {
    await t.addJob({ issueNumber: 1, queuedAt: at(1_000) });
    await t.addJob({ issueNumber: 2, queuedAt: at(2_000) });
    const linear = await t.runner('linear', { trackers: ['linear'] });
    const plain = await t.runner('plain');
    expect(
      claimed(await t.claim(linear.token, { instance: linear.instance })),
    ).toMatchObject({ tracker: null });
    expect(
      claimed(await t.claim(plain.token, { instance: plain.instance })),
    ).toMatchObject({ tracker: null });
  });
});
