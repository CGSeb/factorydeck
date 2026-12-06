import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job, project } from '../db/schema.ts';
import { SHOP, at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();

async function withModel(
  model: string | null,
  effort: string | null,
): Promise<void> {
  await t.h.db
    .update(project)
    .set({ model, effort })
    .where(eq(project.id, t.shopId));
}

async function created(issue: number): Promise<number> {
  const answer = await t.send('POST', '/api/jobs', {
    body: { project: 'shop', issue },
  });
  expect(answer.status).toBe(201);
  return (answer.body as { id: number }).id;
}

async function detail(id: number) {
  const answer = await t.send('GET', `/api/jobs/${String(id)}`);
  return (answer.body as { job: Record<string, unknown> }).job;
}

describe('the model and effort of a job', () => {
  it("gives a person's Build the project's model and effort, shown by GET /api/jobs/<id>", async () => {
    await withModel('opus', 'medium');
    await t.issue(SHOP, 12);
    const id = await created(12);
    expect(await detail(id)).toMatchObject({
      kind: 'build',
      model: 'opus',
      effort: 'medium',
    });
    expect(await t.stored(id)).toMatchObject({
      model: 'opus',
      effort: 'medium',
    });
  });

  it("gives a person's Fix the project's model and effort", async () => {
    await t.h.db
      .update(gitHostProject)
      .set({ bugLabel: 'bug' })
      .where(eq(gitHostProject.remote, SHOP));
    await withModel('Claude-Opus-5-5', 'max');
    await t.issue(SHOP, 4, { labels: ['bug'] });
    const id = await created(4);
    expect(await detail(id)).toMatchObject({
      kind: 'fix',
      model: 'Claude-Opus-5-5',
      effort: 'max',
    });
  });

  it('answers null for a job of a project with neither setting', async () => {
    await t.issue(SHOP, 12);
    const id = await created(12);
    expect(await detail(id)).toMatchObject({ model: null, effort: null });
  });

  it('keeps the values of a queued job when the project settings change', async () => {
    await withModel('opus', 'low');
    await t.issue(SHOP, 12);
    const id = await created(12);
    await withModel('sonnet', null);
    expect(await detail(id)).toMatchObject({ model: 'opus', effort: 'low' });
  });

  it("takes the project's current values again when the job is run again", async () => {
    await t.issue(SHOP, 7);
    const id = await t.addJob({
      issueNumber: 7,
      state: 'failed',
      model: 'opus',
      effort: 'high',
      finishedAt: at(10),
    });
    await withModel('sonnet', 'xhigh');
    const again = await t.send('POST', `/api/jobs/${String(id)}/rerun`, {});
    expect(again).toMatchObject({
      status: 200,
      body: { model: 'sonnet', effort: 'xhigh' },
    });

    await t.h.db.update(job).set({ state: 'failed', finishedAt: at(20) });
    await withModel(null, null);
    const cleared = await t.send('POST', `/api/jobs/${String(id)}/rerun`, {});
    expect(cleared).toMatchObject({
      status: 200,
      body: { model: null, effort: null },
    });
  });
});
