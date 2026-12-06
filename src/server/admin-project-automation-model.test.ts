import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitHostProject, project } from '../db/schema.ts';
import { type AuthHarness, authHarness, signedIn } from '../test/auth-app.ts';

let h: AuthHarness;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
});

afterEach(async () => {
  await h.close();
});

const SHOP = 'github.com/owner/shop';

const OFF = {
  autoBuild: false,
  autoFix: false,
  milestone: null,
  maxRunning: null,
  runnerLabels: [],
  priorityLabels: [],
  model: null,
  effort: null,
};

const MODEL = 'Use a model name, like claude-opus-5-5.';
const EFFORT = 'Effort must be low, medium, high, xhigh, max or null';

async function manager(): Promise<string> {
  await h.addAccount('manager@example.test', { role: 'manager', name: 'M' });
  return signedIn(h.app(), 'manager@example.test');
}

async function shop(agent?: string): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({ name: 'Shop', slug: 'shop', remote: SHOP, createdAt: new Date() })
    .returning({ id: project.id });
  if (agent !== undefined) {
    await h.db.insert(gitHostProject).values({ remote: SHOP, agent });
  }
  return row?.id ?? 0;
}

function put(id: number, body: unknown, cookie: string): Promise<Response> {
  return Promise.resolve(
    h.app().request(`/api/admin/projects/${String(id)}/automation`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    }),
  );
}

async function stored(id: number) {
  const [row] = await h.db
    .select({ model: project.model, effort: project.effort })
    .from(project)
    .where(eq(project.id, id));
  return row;
}

describe('PUT /api/admin/projects/:id/automation model and effort', () => {
  it.each([
    ['an alias', 'opus', 'opus'],
    ['an alias in capitals with spaces', ' OPUS ', 'opus'],
    ['an alias in mixed case', 'Haiku', 'haiku'],
    ['a full name as typed', 'Claude-Opus-5-5', 'Claude-Opus-5-5'],
    ['a name with every allowed sign', ' a.b_c-d:e/f[1m] ', 'a.b_c-d:e/f[1m]'],
    ['a name of 100 characters', 'm'.repeat(100), 'm'.repeat(100)],
    ['null', null, null],
  ])('stores %s on a Claude Code project', async (_, model, expected) => {
    const cookie = await manager();
    const id = await shop();

    const response = await put(id, { ...OFF, model, effort: 'medium' }, cookie);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      model: expected,
      effort: 'medium',
      agent: 'claude-code',
    });
    expect(await stored(id)).toEqual({ model: expected, effort: 'medium' });
  });

  it('stores a Claude Code alias trimmed, as sent, on a project of another agent', async () => {
    const cookie = await manager();
    const id = await shop('codex');

    const response = await put(id, { ...OFF, model: ' Opus ' }, cookie);

    expect(await response.json()).toMatchObject({
      model: 'Opus',
      effort: null,
      agent: 'codex',
    });
    expect(await stored(id)).toEqual({ model: 'Opus', effort: null });
  });

  it('stores each effort level and clears both with null', async () => {
    const cookie = await manager();
    const id = await shop();

    for (const effort of ['low', 'medium', 'high', 'xhigh', 'max']) {
      const response = await put(id, { ...OFF, effort }, cookie);
      expect(await response.json()).toMatchObject({ effort });
    }
    await put(id, { ...OFF, model: 'opus', effort: 'max' }, cookie);
    await put(id, OFF, cookie);

    expect(await stored(id)).toEqual({ model: null, effort: null });
  });
});

describe('PUT /api/admin/projects/:id/automation model and effort refusals', () => {
  const cases: [string, unknown, 'model' | 'effort'][] = [
    ['model missing', { ...OFF, model: undefined }, 'model'],
    ['model a number', { ...OFF, model: 5 }, 'model'],
    ['model a list', { ...OFF, model: ['opus'] }, 'model'],
    ['model empty after trimming', { ...OFF, model: '   ' }, 'model'],
    ['model of 101 characters', { ...OFF, model: 'm'.repeat(101) }, 'model'],
    ['model with a space inside', { ...OFF, model: 'claude opus' }, 'model'],
    ['model with a refused character', { ...OFF, model: 'opus;rm' }, 'model'],
    ['model starting with -', { ...OFF, model: '-x' }, 'model'],
    ['model starting with .', { ...OFF, model: '.opus' }, 'model'],
    ['effort missing', { ...OFF, effort: undefined }, 'effort'],
    ['effort in capitals', { ...OFF, effort: 'HIGH' }, 'effort'],
    ['effort unknown', { ...OFF, effort: 'extreme' }, 'effort'],
    ['effort a number', { ...OFF, effort: 3 }, 'effort'],
  ];

  it.each(cases)(
    'refuses %s with 400 and stores nothing',
    async (_, body, field) => {
      const cookie = await manager();
      const id = await shop();

      const response = await put(id, body, cookie);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: field === 'model' ? MODEL : EFFORT,
        field,
      });
      expect(await stored(id)).toEqual({ model: null, effort: null });
    },
  );

  it('checks the model after the existing fields and before the effort', async () => {
    const cookie = await manager();
    const id = await shop();

    const priority = await put(
      id,
      { ...OFF, priorityLabels: 'P0', model: 1, effort: 1 },
      cookie,
    );
    const model = await put(id, { ...OFF, model: 1, effort: 1 }, cookie);

    expect(await priority.json()).toMatchObject({ field: 'priorityLabels' });
    expect(await model.json()).toMatchObject({ field: 'model' });
  });
});
