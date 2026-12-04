import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, runnerToken, runnerTokenProject } from '../db/schema.ts';
import { runnerTokenTest, TOKENS } from '../test/runner-tokens.ts';
import {
  EMPTY,
  FORMAT,
  SHOP_LIST,
  projectRoutes,
} from '../test/runner-projects.ts';

const t = runnerTokenTest();
const { put, create, tokenProjects } = projectRoutes(t);

describe('POST /api/runner-tokens projects', () => {
  it('takes all projects by default and keeps the 201 body', async () => {
    const created = await create({ name: 'Fleet' });
    expect(created.status).toBe(201);
    expect(Object.keys(created.body as object).sort()).toEqual([
      'id',
      'name',
      'token',
    ]);
    const id = (created.body as { id: number }).id;
    expect(await tokenProjects(id)).toBe('all');
  });

  it('stores a selection, counting a repeated id once, and lists it sorted', async () => {
    const created = await create({
      name: 'Fleet',
      projects: [t.storeId, t.shopId, t.storeId],
    });
    expect(created.status).toBe(201);
    const id = (created.body as { id: number }).id;
    expect(await tokenProjects(id)).toEqual([
      { id: t.shopId, name: 'shop' },
      { id: t.storeId, name: 'store' },
    ]);
    expect(
      await t.h.db
        .select()
        .from(runnerTokenProject)
        .where(eq(runnerTokenProject.tokenId, id)),
    ).toHaveLength(2);
  });

  it('accepts "all" explicitly', async () => {
    const created = await create({ name: 'Fleet', projects: 'all' });
    expect(await tokenProjects((created.body as { id: number }).id)).toBe(
      'all',
    );
  });

  it.each([
    [null],
    ['everything'],
    [3],
    [{}],
    [[1.5]],
    [[0]],
    [[-1]],
    [['1']],
    [[Number.MAX_SAFE_INTEGER + 1]],
    [[1, null]],
  ])('refuses the format of %j', async (projects) => {
    expect(await create({ name: 'Fleet', projects })).toEqual({
      status: 400,
      body: FORMAT,
    });
  });

  it('refuses an empty list, then an unknown id, storing nothing', async () => {
    expect(await create({ name: 'Fleet', projects: [] })).toEqual({
      status: 400,
      body: EMPTY,
    });
    expect(
      await create({ name: 'Fleet', projects: [t.shopId, 987654, 987655] }),
    ).toEqual({
      status: 400,
      body: { error: 'Unknown project 987654', field: 'projects' },
    });
    expect(await t.h.db.select().from(runnerToken)).toHaveLength(0);
  });

  it('checks the name before the projects, and the projects before a taken name', async () => {
    expect(await create({ projects: 'bad' })).toMatchObject({
      body: { field: 'name' },
    });
    await create({ name: 'Fleet' });
    expect(await create({ name: 'fleet', projects: [987654] })).toEqual({
      status: 400,
      body: { error: 'Unknown project 987654', field: 'projects' },
    });
    expect((await create({ name: 'fleet', projects: [t.shopId] })).status).toBe(
      409,
    );
  });
});

describe('PUT /api/runner-tokens/<id>/projects', () => {
  it('replaces the projects and answers 204', async () => {
    const { id } = await t.createToken('Fleet');
    expect(
      await put(`${TOKENS}/${String(id)}/projects`, { projects: [t.shopId] }),
    ).toEqual({ status: 204, body: null });
    expect(await tokenProjects(id)).toEqual(SHOP_LIST(t.shopId));
    await put(`${TOKENS}/${String(id)}/projects`, {
      projects: [t.storeId],
    });
    expect(await tokenProjects(id)).toEqual([{ id: t.storeId, name: 'store' }]);
    await put(`${TOKENS}/${String(id)}/projects`, { projects: 'all' });
    expect(await tokenProjects(id)).toBe('all');
    expect(await t.h.db.select().from(runnerTokenProject)).toHaveLength(0);
  });

  it('answers in order: 403, 404 of the path, format, empty, 404 of the token, unknown project', async () => {
    const { id } = await t.createToken('Fleet');
    const path = `${TOKENS}/${String(id)}/projects`;
    expect(await put(path, { projects: 'all' }, t.ada.cookie)).toEqual({
      status: 403,
      body: { error: 'Managers only' },
    });
    for (const bad of ['abc', '0', '1.5', '99999999999999999999']) {
      expect(await put(`${TOKENS}/${bad}/projects`, { projects: 'x' })).toEqual(
        {
          status: 404,
          body: { error: 'Runner token not found' },
        },
      );
    }
    for (const body of [{}, { projects: null }, { projects: 'x' }, 'nope']) {
      expect(await put(path, body)).toEqual({ status: 400, body: FORMAT });
    }
    expect(await put(`${TOKENS}/987654/projects`, { projects: [] })).toEqual({
      status: 400,
      body: EMPTY,
    });
    expect(await put(`${TOKENS}/987654/projects`, { projects: [1] })).toEqual({
      status: 404,
      body: { error: 'Runner token not found' },
    });
    expect(await put(path, { projects: [t.shopId, 987654] })).toEqual({
      status: 400,
      body: { error: 'Unknown project 987654', field: 'projects' },
    });
    expect(await tokenProjects(id)).toBe('all');
  });

  it('answers 503 while the database does not answer', async () => {
    const { id } = await t.createToken('Fleet');
    t.h.databaseUp = () => false;
    expect(
      (await put(`${TOKENS}/${String(id)}/projects`, { projects: 'all' }))
        .status,
    ).toBe(503);
  });

  it('keeps the last of two writes at once, both answering 204', async () => {
    const { id } = await t.createToken('Fleet');
    const path = `${TOKENS}/${String(id)}/projects`;
    const answers = await Promise.all([
      put(path, { projects: [t.shopId] }),
      put(path, { projects: [t.storeId] }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    const stored = await tokenProjects(id);
    expect([
      SHOP_LIST(t.shopId),
      [{ id: t.storeId, name: 'store' }],
    ]).toContainEqual(stored);
  });

  it('never answers 500 for a project removed at the same time, and stores nothing of it', async () => {
    const { id } = await t.createToken('Fleet');
    const [answer] = await Promise.all([
      put(`${TOKENS}/${String(id)}/projects`, { projects: [t.storeId] }),
      t.h.db.delete(project).where(eq(project.id, t.storeId)),
    ]);
    expect([204, 400]).toContain(answer.status);
    expect(
      await t.h.db
        .select()
        .from(runnerTokenProject)
        .where(eq(runnerTokenProject.projectId, t.storeId)),
    ).toEqual([]);
  });
});
