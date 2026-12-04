import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { runner, runnerProject } from '../db/schema.ts';
import { START } from '../test/auth-app.ts';
import { runnerTokenTest, TOKENS } from '../test/runner-tokens.ts';
import {
  EMPTY,
  FORMAT,
  SHOP_LIST,
  projectRoutes,
} from '../test/runner-projects.ts';

const t = runnerTokenTest();
const { put, runnerProjects } = projectRoutes(t);

describe('PUT /api/runners/<id>/projects', () => {
  it('stores an own choice, online or not, and removes it with null', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: null,
      allowedProjects: 'all',
    });
    const path = `/api/runners/${String(runnerId)}/projects`;
    expect(await put(path, { projects: [t.shopId] })).toEqual({
      status: 204,
      body: null,
    });
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: SHOP_LIST(t.shopId),
      allowedProjects: SHOP_LIST(t.shopId),
    });
    t.cli.later(120_000);
    await put(path, { projects: 'all' });
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: 'all',
      allowedProjects: 'all',
    });
    await put(path, { projects: null });
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: null,
      allowedProjects: 'all',
    });
  });

  it('takes the projects of the token when it has no choice of its own', async () => {
    const { token, id } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] });
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: null,
      allowedProjects: [{ id: t.storeId, name: 'store' }],
    });
    await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: 'all',
    });
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: 'all',
      allowedProjects: 'all',
    });
  });

  it('stores "all" as no choice for a runner of a CLI connection', async () => {
    const { token } = await t.runner('laptop');
    const [stored] = await t.h.db.select().from(runner);
    const id = stored?.id ?? 0;
    expect(await runnerProjects(id)).toMatchObject({ ownProjects: null });
    const path = `/api/runners/${String(id)}/projects`;
    await put(path, { projects: 'all' });
    expect(await runnerProjects(id)).toMatchObject({
      ownProjects: null,
      allowedProjects: 'all',
    });
    await put(path, { projects: [t.shopId] });
    expect(await runnerProjects(id)).toMatchObject({
      ownProjects: SHOP_LIST(t.shopId),
    });
    expect(token).not.toBe('');
  });

  it('answers in order: 403, 404 of the path, format, empty, 404 of the runner, unknown project', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    const path = `/api/runners/${String(runnerId)}/projects`;
    expect(await put(path, { projects: 'all' }, t.ada.cookie)).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    expect(await put('/api/runners/abc/projects', { projects: 'x' })).toEqual({
      status: 404,
      body: { error: 'Runner not found' },
    });
    for (const body of [{}, { projects: 'x' }, { projects: [0] }]) {
      expect(await put(path, body)).toEqual({ status: 400, body: FORMAT });
    }
    expect(await put('/api/runners/987654/projects', { projects: [] })).toEqual(
      {
        status: 400,
        body: EMPTY,
      },
    );
    expect(
      await put('/api/runners/987654/projects', { projects: [1] }),
    ).toEqual({
      status: 404,
      body: { error: 'Runner not found' },
    });
    expect(await put(path, { projects: [987654] })).toEqual({
      status: 400,
      body: { error: 'Unknown project 987654', field: 'projects' },
    });
    t.h.databaseUp = () => false;
    expect((await put(path, { projects: 'all' })).status).toBe(503);
  });

  it('answers 404 for a runner the list does not show', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    await t.h.db
      .update(runner)
      .set({ lastSeenAt: new Date(START.getTime() - 40 * 86_400_000) });
    expect(
      await put(`/api/runners/${String(runnerId)}/projects`, {
        projects: 'all',
      }),
    ).toEqual({ status: 404, body: { error: 'Runner not found' } });
  });

  it('deletes the own choice with the runner', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: [t.shopId],
    });
    await t.h.db.delete(runner).where(eq(runner.id, runnerId));
    expect(await t.h.db.select().from(runnerProject)).toEqual([]);
    const again = await t.tokenRunner(token, 'box');
    expect(await runnerProjects(again.runnerId)).toMatchObject({
      ownProjects: null,
    });
  });

  it('keeps the choice across heartbeats', async () => {
    const { token } = await t.createToken('Fleet');
    const { runnerId } = await t.tokenRunner(token, 'box');
    await put(`/api/runners/${String(runnerId)}/projects`, {
      projects: [t.shopId],
    });
    await t.tokenRunner(token, 'box');
    expect(await runnerProjects(runnerId)).toMatchObject({
      ownProjects: SHOP_LIST(t.shopId),
    });
  });
});
