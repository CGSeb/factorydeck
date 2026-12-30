import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, job } from '../db/schema.ts';
import { SHOP, at, jobsTest } from '../test/jobs.ts';

const t = jobsTest();
const BOTH = ['codex', 'claude-code'];

async function withRoleAgents(roleAgents: string[]): Promise<void> {
  await t.h.db
    .update(gitHostProject)
    .set({ roleAgents })
    .where(eq(gitHostProject.remote, SHOP));
}

async function created(issue: number): Promise<number> {
  const answer = await t.send('POST', '/api/jobs', {
    body: { project: 'shop', issue },
  });
  expect(answer.status).toBe(201);
  return (answer.body as { id: number }).id;
}

async function roleAgentsOf(id: number): Promise<string[] | undefined> {
  return (await t.stored(id))?.roleAgents;
}

describe('the role agents of a job', () => {
  it("gives a person's Build and Fix the project's role agents", async () => {
    await t.h.db
      .update(gitHostProject)
      .set({ bugLabel: 'bug' })
      .where(eq(gitHostProject.remote, SHOP));
    await withRoleAgents(BOTH);
    await t.issue(SHOP, 12);
    await t.issue(SHOP, 4, { labels: ['bug'] });
    const build = await created(12);
    const fix = await created(4);
    expect(await t.stored(build)).toMatchObject({
      kind: 'build',
      roleAgents: BOTH,
    });
    expect(await t.stored(fix)).toMatchObject({
      kind: 'fix',
      roleAgents: BOTH,
    });
  });

  it('gives an empty list to a job of a project without role agents or without settings', async () => {
    await t.issue(SHOP, 12);
    expect(await roleAgentsOf(await created(12))).toEqual([]);
    await t.h.db.delete(gitHostProject);
    await t.issue(SHOP, 13);
    expect(await roleAgentsOf(await created(13))).toEqual([]);
  });

  it('keeps the list of a queued job when the project settings change', async () => {
    await withRoleAgents(BOTH);
    await t.issue(SHOP, 12);
    const id = await created(12);
    await withRoleAgents([]);
    expect(await roleAgentsOf(id)).toEqual(BOTH);
  });

  it("takes the project's current list again when the job is run again", async () => {
    await t.issue(SHOP, 7);
    const id = await t.addJob({
      issueNumber: 7,
      state: 'failed',
      roleAgents: ['codex'],
      finishedAt: at(10),
    });
    await withRoleAgents(BOTH);
    const again = await t.send('POST', `/api/jobs/${String(id)}/rerun`, {});
    expect(again.status).toBe(200);
    expect(await roleAgentsOf(id)).toEqual(BOTH);

    await t.h.db.update(job).set({ state: 'failed', finishedAt: at(20) });
    await withRoleAgents([]);
    await t.send('POST', `/api/jobs/${String(id)}/rerun`, {});
    expect(await roleAgentsOf(id)).toEqual([]);
  });
});
