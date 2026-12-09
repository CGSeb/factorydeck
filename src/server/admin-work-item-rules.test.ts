import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { project, projectRule, trackerConnection } from '../db/schema.ts';
import { DEFAULT_ROLE_RULES } from '../roles/default-roles.ts';
import {
  DEFAULT_WORK_ITEM_RULES,
  defaultWorkItemRules,
} from '../roles/default-work-items.ts';
import {
  type AuthHarness,
  authHarness,
  get,
  signedIn,
} from '../test/auth-app.ts';
import { roleRuleClient } from '../test/role-rule-client.ts';

let h: AuthHarness;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
});

afterEach(async () => {
  await h.close();
});

const { path, manager, added, stored, put } = roleRuleClient(
  () => h,
  'work_item',
);
const roles = roleRuleClient(() => h);

function title(pattern = '#(\\d+)') {
  return { from: 'title', pattern };
}

describe('GET /api/admin/projects/<id>/rules/work_item', () => {
  it('answers the default work item rules of a project added through the API', async () => {
    const cookie = await manager();
    const id = await added(cookie);

    const response = await get(h.app(), path(id), cookie);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      refreshSeconds: 10,
      rules: DEFAULT_WORK_ITEM_RULES,
      defaults: DEFAULT_WORK_ITEM_RULES,
    });
    const rows = await h.db
      .select({ kind: projectRule.kind, source: projectRule.source })
      .from(projectRule)
      .where(eq(projectRule.projectId, id))
      .orderBy(projectRule.kind, projectRule.position);
    expect(rows.filter((row) => row.kind === 'work_item')).toEqual(
      DEFAULT_WORK_ITEM_RULES.map(({ from }) => ({
        kind: 'work_item',
        source: from,
      })),
    );
  });

  it('answers the defaults of the effective team of a Linear project', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const [connection] = await h.db
      .insert(trackerConnection)
      .values({
        kind: 'linear',
        name: 'Example Linear',
        site: 'example',
        defaultScope: 'ENG',
        tokenCiphertext: 'v1:unused',
        tokenSetAt: new Date(),
        createdAt: new Date(),
      })
      .returning({ id: trackerConnection.id });
    await h.db
      .update(project)
      .set({ trackerConnectionId: connection?.id ?? null })
      .where(eq(project.id, id));
    const engAnswer = await get(h.app(), path(id), cookie);
    expect(await engAnswer.json()).toMatchObject({
      rules: DEFAULT_WORK_ITEM_RULES,
      defaults: defaultWorkItemRules('ENG'),
    });
    await h.db
      .update(project)
      .set({ trackerTeam: 'OPS' })
      .where(eq(project.id, id));
    const opsAnswer = await get(h.app(), path(id), cookie);
    expect(await opsAnswer.json()).toMatchObject({
      defaults: defaultWorkItemRules('OPS'),
    });
  });

  it('answers the defaults of the effective Jira project key of a Jira project', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const [connection] = await h.db
      .insert(trackerConnection)
      .values({
        kind: 'jira',
        name: 'Acme Jira',
        site: 'https://acme.atlassian.net',
        defaultScope: 'ABC',
        email: 'bot@example.test',
        tokenCiphertext: 'v1:unused',
        tokenSetAt: new Date(),
        createdAt: new Date(),
      })
      .returning({ id: trackerConnection.id });
    await h.db
      .update(project)
      .set({ trackerConnectionId: connection?.id ?? null })
      .where(eq(project.id, id));
    const abcAnswer = await get(h.app(), path(id), cookie);
    expect(await abcAnswer.json()).toMatchObject({
      rules: DEFAULT_WORK_ITEM_RULES,
      defaults: defaultWorkItemRules('ABC'),
    });
    await h.db
      .update(project)
      .set({ trackerTeam: 'AB2' })
      .where(eq(project.id, id));
    const ab2Answer = await get(h.app(), path(id), cookie);
    expect(await ab2Answer.json()).toMatchObject({
      defaults: defaultWorkItemRules('AB2'),
    });
  });

  it('answers an empty list for a project with no work item row', async () => {
    const cookie = await manager();
    const [row] = await h.db
      .insert(project)
      .values({
        name: 'Bare',
        slug: 'bare',
        remote: 'github.com/owner/bare',
        createdAt: new Date(),
      })
      .returning();
    expect(await stored(cookie, row?.id ?? 0)).toEqual([]);
  });

  it.each(['999', '0', '-1', 'abc', '1.5'])(
    'answers 404 for the id %s',
    async (id) => {
      const cookie = await manager();
      const response = await get(h.app(), path(id), cookie);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    },
  );

  it('answers 503 unreachable when the database does not answer', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const response = await Promise.resolve(
      h.app(false).request(path(id), { headers: { cookie } }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });
});

describe('PUT /api/admin/projects/<id>/rules/work_item', () => {
  it('replaces the work item rules, stores each pattern as typed, and answers them in the same shape', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const rules = [
      { from: 'branch', pattern: '^[a-z]+/(\\d+)-', extra: 'x' },
      { from: 'marker', pattern: ' Done: #(\\d+) \\((?<role>\\w+)\\)' },
      { from: 'marker', pattern: '^Closes #(\\d+)$' },
      { from: 'title', pattern: ' issue (\\d+) ' },
    ];

    const response = await put(id, { rules }, cookie);

    const expected = rules.map(({ from, pattern }) => ({ from, pattern }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rules: expected });
    expect(await stored(cookie, id)).toEqual(expected);
    const rows = await h.db
      .select({ source: projectRule.source, pattern: projectRule.pattern })
      .from(projectRule)
      .where(eq(projectRule.projectId, id))
      .orderBy(projectRule.position);
    expect(rows.filter((row) => row.source !== null)).toEqual(
      expected.map(({ from, pattern }) => ({ source: from, pattern })),
    );
  });

  it('saves an empty list and leaves the role rules alone', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const response = await put(id, { rules: [] }, cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rules: [] });
    expect(await stored(cookie, id)).toEqual([]);
    expect(await roles.stored(cookie, id)).toEqual(DEFAULT_ROLE_RULES);
  });

  it('keeps each project its own rules', async () => {
    const cookie = await manager();
    const shop = await added(cookie);
    const store = await added(cookie, 'https://github.com/owner/store');
    await put(shop, { rules: [title()] }, cookie);
    expect(await stored(cookie, shop)).toEqual([title()]);
    expect(await stored(cookie, store)).toEqual(DEFAULT_WORK_ITEM_RULES);
  });

  it('lets the last save win', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    await Promise.all([
      put(id, { rules: [title('first (\\d+)')] }, cookie),
      put(id, { rules: [title('second (\\d+)'), title()] }, cookie),
    ]);
    expect([
      [title('first (\\d+)')],
      [title('second (\\d+)'), title()],
    ]).toContainEqual(await stored(cookie, id));
  });

  it.each(['999', '0', 'abc'])(
    'answers 404 for the id %s before refusing the body',
    async (id) => {
      const cookie = await manager();
      const response = await put(id, { rules: [{ from: 'body' }] }, cookie);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    },
  );

  it('answers 404 once the project is removed', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    await h.db.delete(project).where(eq(project.id, id));
    for (const body of [{ rules: [title()] }, { rules: 'x' }]) {
      const response = await put(id, body, cookie);
      expect(response.status).toBe(404);
    }
    expect((await get(h.app(), path(id), cookie)).status).toBe(404);
  });

  it('answers 503 unreachable when the database does not answer', async () => {
    const cookie = await manager();
    const id = await added(cookie);
    const response = await Promise.resolve(
      h.app(false).request(path(id), {
        method: 'PUT',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ rules: [] }),
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });
});

describe('the work item rule routes', () => {
  it.each(['GET', 'PUT'])('answer a dev 403 on %s', async (method) => {
    const cookie = await manager();
    const id = await added(cookie);
    await h.addAccount('dev@example.test');
    const dev = await signedIn(h.app(), 'dev@example.test');
    const response = await Promise.resolve(
      h.app().request(path(id), {
        method,
        headers: { cookie: dev, 'content-type': 'application/json' },
        ...(method === 'PUT' ? { body: JSON.stringify({ rules: [] }) } : {}),
      }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'Managers only' });
    expect(await stored(cookie, id)).toEqual(DEFAULT_WORK_ITEM_RULES);
  });

  it.each(['GET', 'PUT'])(
    'answer 401 without a session on %s',
    async (method) => {
      const response = await Promise.resolve(
        h.app().request(path(1), { method }),
      );
      expect(response.status).toBe(401);
    },
  );
});
