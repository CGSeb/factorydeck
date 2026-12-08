import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, runner } from '../db/schema.ts';
import { at } from '../test/jobs.ts';
import { runnerTokenTest, TOKENS } from '../test/runner-tokens.ts';
import { projectRoutes } from '../test/runner-projects.ts';

const t = runnerTokenTest();
const { put, tokenProjects, runnerProjects, claimedIssue } = projectRoutes(t);

describe('a claim and the allowed projects', () => {
  it('skips the jobs of other projects without holding a younger one back', async () => {
    const { token, id } = await t.createToken('Fleet');
    const { instance } = await t.tokenRunner(token, 'box', { slots: 4 });
    await t.addJob({ issueNumber: 1, projectId: t.storeId });
    await t.addJob({ issueNumber: 2, queuedAt: at(1_000) });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.shopId] });
    expect(await claimedIssue(token, 'box', instance)).toBe(2);
    expect(await claimedIssue(token, 'box', instance)).toBeUndefined();
    await put(`${TOKENS}/${String(id)}/projects`, { projects: 'all' });
    expect(await claimedIssue(token, 'box', instance)).toBe(1);
  });

  it('lets the own choice of a runner win over its token', async () => {
    const { token, id } = await t.createToken('Fleet');
    const { instance, runnerId } = await t.tokenRunner(token, 'box', {
      slots: 4,
    });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.shopId] });
    await t.addJob({ issueNumber: 1, projectId: t.storeId });
    expect(await claimedIssue(token, 'box', instance)).toBeUndefined();
    await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: [t.storeId],
    });
    expect(await claimedIssue(token, 'box', instance)).toBe(1);
  });

  it('limits a runner of a CLI connection and an older runner too', async () => {
    const { token, instance } = await t.runner('laptop', { slots: 4 });
    const [stored] = await t.h.db.select().from(runner);
    await t.addJob({ issueNumber: 1, projectId: t.storeId });
    await put(`/api/runners/${String(stored?.id ?? 0)}/projects`, {
      projects: [t.shopId],
    });
    expect((await t.claim(token, { instance })).status).toBe(204);
    await put(`/api/runners/${String(stored?.id ?? 0)}/projects`, {
      projects: null,
    });
    expect((await t.claim(token, { instance })).status).toBe(200);
  });

  it('keeps the runs under way and the queued jobs when the choice changes', async () => {
    const { token, id } = await t.createToken('Fleet');
    const { instance } = await t.tokenRunner(token, 'box', { slots: 4 });
    const running = await t.addJob({ issueNumber: 1 });
    const queued = await t.addJob({ issueNumber: 2, queuedAt: at(1_000) });
    expect(await claimedIssue(token, 'box', instance)).toBe(1);
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    expect((await t.stored(running))?.state).toBe('running');
    expect((await t.stored(queued))?.state).toBe('queued');
  });

  it('allows no project once the last selected one is removed, never all', async () => {
    const { token, id } = await t.createToken('Fleet');
    const { instance, runnerId } = await t.tokenRunner(token, 'box');
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: [t.storeId],
    });
    await t.h.db.delete(project).where(eq(project.id, t.storeId));
    expect(await tokenProjects(id)).toEqual([]);
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: [],
      allowedProjects: [],
    });
    await t.addJob({ issueNumber: 1 });
    expect(await claimedIssue(token, 'box', instance)).toBeUndefined();
    await put(`/api/runners/${String(runnerId)}/projects`, { projects: null });
    expect(await runnerProjects(runnerId)).toMatchObject({
      allowedProjects: [],
    });
  });
});

describe('waitingFor with the allowed projects', () => {
  async function waiting(id: number): Promise<unknown> {
    const job = (await t.send('GET', `/api/jobs/${String(id)}`)).body as {
      job: { waitingFor: unknown };
    };
    return job.job.waitingFor;
  }

  it('names the project when no runner reporting the agent is allowed it', async () => {
    const { token, id } = await t.createToken('Fleet');
    await t.tokenRunner(token, 'box');
    const job = await t.addJob({ issueNumber: 1, runsOn: ['gpu'] });
    expect(await waiting(job)).toEqual({
      agent: null,
      labels: ['gpu'],
      project: false,
      tracker: null,
    });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    expect(await waiting(job)).toEqual({
      agent: null,
      labels: [],
      project: true,
      tracker: null,
    });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: 'all' });
    await t.tokenRunner(token, 'box', { labels: ['gpu'] });
    expect(await waiting(job)).toBeNull();
  });

  it('still names the agent when no online runner reports it', async () => {
    const { token, id } = await t.createToken('Fleet');
    await t.tokenRunner(token, 'box', { agents: ['codex'] });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    const job = await t.addJob({ issueNumber: 1 });
    expect(await waiting(job)).toEqual({
      agent: 'claude-code',
      labels: [],
      project: false,
      tracker: null,
    });
  });

  it('shows the project warning of an automation no runner can take', async () => {
    const { token, id } = await t.createToken('Fleet');
    await t.tokenRunner(token, 'box', { agents: ['codex', 'claude-code'] });
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    const list = (
      await t.send('GET', '/api/admin/projects', { cookie: t.bob.cookie })
    ).body as {
      projects: { slug: string; automation: { waitingFor: unknown } }[];
    };
    const shop = list.projects.find((item) => item.slug === 'shop');
    const store = list.projects.find((item) => item.slug === 'store');
    expect(shop?.automation.waitingFor).toEqual({
      agent: null,
      labels: [],
      project: true,
      tracker: null,
    });
    expect(store?.automation.waitingFor).toBeNull();
  });
});
