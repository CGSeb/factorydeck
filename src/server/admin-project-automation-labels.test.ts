import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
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

async function signIn(role: 'manager' | 'dev'): Promise<string> {
  await h.addAccount(`${role}@example.test`, { role, name: role });
  return signedIn(h.app(), `${role}@example.test`);
}

async function shop(): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({ name: 'Shop', slug: 'shop', remote: SHOP, createdAt: new Date() })
    .returning({ id: project.id });
  return row?.id ?? 0;
}

function put(
  id: number | string,
  body: unknown,
  cookie: string,
  up = true,
): Promise<Response> {
  return Promise.resolve(
    h.app(up).request(`/api/admin/projects/${String(id)}/automation`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

async function stored(id: number) {
  const [row] = await h.db.select().from(project).where(eq(project.id, id));
  return {
    autoBuild: row?.autoBuild,
    autoFix: row?.autoFix,
    milestone: row?.autoMilestone,
    maxRunning: row?.maxRunning,
    runnerLabels: row?.runnerLabels,
    priorityLabels: row?.priorityLabels,
    model: row?.model,
    effort: row?.effort,
  };
}

const PRIORITY =
  'Priority labels must be at most 10 labels of 1 to 50 characters';
const ELEVEN = Array.from({ length: 11 }, (_, i) => `P${String(i)}`);

describe('PUT /api/admin/projects/:id/automation bounds', () => {
  it('takes the bounds: a 200-character milestone, 1 and 32 jobs, 20 labels', async () => {
    const cookie = await signIn('manager');
    const id = await shop();
    const labels = Array.from({ length: 20 }, (_, i) => `l${String(i)}`);

    const low = await put(
      id,
      { ...OFF, milestone: 'm'.repeat(200), maxRunning: 1 },
      cookie,
    );
    const high = await put(
      id,
      { ...OFF, maxRunning: 32, runnerLabels: labels },
      cookie,
    );

    expect(low.status).toBe(200);
    expect(high.status).toBe(200);
    expect((await stored(id)).runnerLabels).toEqual(labels.toSorted());
  });

  it('takes 10 priority labels once parsed and a label of 50 characters after trimming', async () => {
    const cookie = await signIn('manager');
    const id = await shop();
    const ten = ELEVEN.slice(0, 10);
    const long = 'p'.repeat(50);

    const many = await put(
      id,
      { ...OFF, priorityLabels: [ten.join(','), 'p0', ' P9 ', ''] },
      cookie,
    );
    expect(many.status).toBe(200);
    expect((await stored(id)).priorityLabels).toEqual(ten);

    const wide = await put(
      id,
      { ...OFF, priorityLabels: [`  ${long}  `] },
      cookie,
    );
    expect(wide.status).toBe(200);
    expect((await stored(id)).priorityLabels).toEqual([long]);
  });

  it('clears the priority labels with an empty list', async () => {
    const cookie = await signIn('manager');
    const id = await shop();
    await put(id, { ...OFF, priorityLabels: ['P0'] }, cookie);

    const response = await put(id, OFF, cookie);

    expect(await response.json()).toMatchObject({ priorityLabels: [] });
    expect((await stored(id)).priorityLabels).toEqual([]);
  });
});

describe('PUT /api/admin/projects/:id/automation priority label refusals', () => {
  const cases: [string, unknown][] = [
    ['missing', { ...OFF, priorityLabels: undefined }],
    ['null', { ...OFF, priorityLabels: null }],
    ['text', { ...OFF, priorityLabels: 'P0' }],
    ['holding a number', { ...OFF, priorityLabels: ['P0', 1] }],
    ['holding null', { ...OFF, priorityLabels: [null] }],
    [
      '11 labels once parsed',
      {
        ...OFF,
        priorityLabels: [ELEVEN.slice(0, 5).join(','), ...ELEVEN.slice(5)],
      },
    ],
    ['a label of 51 characters', { ...OFF, priorityLabels: ['p'.repeat(51)] }],
  ];

  it.each(cases)(
    'refuses priority labels %s with 400 and stores nothing',
    async (_, body) => {
      const cookie = await signIn('manager');
      const id = await shop();

      const response = await put(id, body, cookie);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: PRIORITY,
        field: 'priorityLabels',
      });
      expect(await stored(id)).toEqual(OFF);
    },
  );

  it('checks the priority labels after the runner labels', async () => {
    const cookie = await signIn('manager');
    const id = await shop();

    const response = await put(
      id,
      { ...OFF, runnerLabels: 1, priorityLabels: 1 },
      cookie,
    );

    expect(await response.json()).toMatchObject({ field: 'runnerLabels' });
  });
});
