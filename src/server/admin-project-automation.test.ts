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
};

const LABELS_ERROR =
  'Labels must be at most 20 names of letters, digits, ., _ or -';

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
  };
}

describe('PUT /api/admin/projects/:id/automation', () => {
  it('replaces the five settings and answers the automation after the save', async () => {
    const cookie = await signIn('manager');
    const id = await shop();
    await h.db
      .insert(gitHostProject)
      .values({ remote: SHOP, parallelWorkers: 4 });

    const response = await put(
      id,
      {
        autoBuild: true,
        autoFix: true,
        milestone: '  Release 2  ',
        maxRunning: 5,
        runnerLabels: [' Linux', 'gpu', 'GPU', 'a.b_c-d'],
        extra: 1,
      },
      cookie,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      autoBuild: true,
      autoFix: true,
      milestone: 'Release 2',
      maxRunning: 5,
      runnerLabels: ['a.b_c-d', 'gpu', 'linux'],
      parallelWorkers: 4,
      waitingFor: { agent: 'claude-code', labels: [], project: false },
    });
    expect(await stored(id)).toEqual({
      autoBuild: true,
      autoFix: true,
      milestone: 'Release 2',
      maxRunning: 5,
      runnerLabels: ['a.b_c-d', 'gpu', 'linux'],
    });
  });

  it('clears the milestone and the jobs at once with null, and keeps none and all as titles', async () => {
    const cookie = await signIn('manager');
    const id = await shop();
    await put(id, { ...OFF, milestone: 'x', maxRunning: 3 }, cookie);

    const cleared = await put(id, OFF, cookie);
    const none = await put(id, { ...OFF, milestone: 'none' }, cookie);

    expect(await cleared.json()).toMatchObject({
      milestone: null,
      maxRunning: null,
      parallelWorkers: null,
    });
    expect(await none.json()).toMatchObject({ milestone: 'none' });
  });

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

  it('refuses a dev with 403 and stores nothing', async () => {
    const cookie = await signIn('dev');
    const id = await shop();

    const response = await put(id, { ...OFF, autoBuild: true }, cookie);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'Managers only' });
    expect((await stored(id)).autoBuild).toBe(false);
  });

  it('answers 404 for an id that is not a positive integer or no project, before the body', async () => {
    const cookie = await signIn('manager');
    const id = await shop();

    const answers = await Promise.all(
      ['0', '01', 'abc', '-1', String(id + 1)].map(async (path) => {
        const response = await put(path, {}, cookie);
        return [response.status, await response.json()] as const;
      }),
    );

    expect(answers).toEqual(
      Array.from({ length: 5 }, () => [404, { error: 'Not found' }]),
    );
  });

  it('answers 503 while the database is unreachable', async () => {
    const cookie = await signIn('manager');
    const id = await shop();

    const response = await put(id, OFF, cookie, false);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'unreachable',
      refreshSeconds: 10,
    });
  });
});

describe('PUT /api/admin/projects/:id/automation refusals', () => {
  const MILESTONE = 'Milestone must be text of 1 to 200 characters';
  const JOBS = 'Jobs at once must be a whole number from 1 to 32';
  const cases: [string, unknown, string, string][] = [
    ['not an object', '[1]', 'autoBuild', 'Must be true or false'],
    ['empty', {}, 'autoBuild', 'Must be true or false'],
    [
      'autoBuild text',
      { ...OFF, autoBuild: 'true' },
      'autoBuild',
      'Must be true or false',
    ],
    [
      'autoFix missing',
      { autoBuild: true },
      'autoFix',
      'Must be true or false',
    ],
    [
      'autoFix null',
      { ...OFF, autoFix: null },
      'autoFix',
      'Must be true or false',
    ],
    [
      'milestone missing',
      { autoBuild: true, autoFix: false },
      'milestone',
      MILESTONE,
    ],
    ['milestone blank', { ...OFF, milestone: '   ' }, 'milestone', MILESTONE],
    ['milestone number', { ...OFF, milestone: 2 }, 'milestone', MILESTONE],
    [
      'milestone too long',
      { ...OFF, milestone: 'm'.repeat(201) },
      'milestone',
      MILESTONE,
    ],
    [
      'maxRunning missing',
      { ...OFF, maxRunning: undefined },
      'maxRunning',
      JOBS,
    ],
    ['maxRunning 0', { ...OFF, maxRunning: 0 }, 'maxRunning', JOBS],
    ['maxRunning 33', { ...OFF, maxRunning: 33 }, 'maxRunning', JOBS],
    ['maxRunning 1.5', { ...OFF, maxRunning: 1.5 }, 'maxRunning', JOBS],
    ['maxRunning text', { ...OFF, maxRunning: '3' }, 'maxRunning', JOBS],
    [
      'labels missing',
      { ...OFF, runnerLabels: undefined },
      'runnerLabels',
      LABELS_ERROR,
    ],
    [
      'labels text',
      { ...OFF, runnerLabels: 'gpu' },
      'runnerLabels',
      LABELS_ERROR,
    ],
    [
      'labels bad name',
      { ...OFF, runnerLabels: ['gpu', '-x'] },
      'runnerLabels',
      LABELS_ERROR,
    ],
    [
      'labels empty name',
      { ...OFF, runnerLabels: [' '] },
      'runnerLabels',
      LABELS_ERROR,
    ],
    [
      'labels 21 as sent',
      { ...OFF, runnerLabels: Array<string>(21).fill('gpu') },
      'runnerLabels',
      LABELS_ERROR,
    ],
  ];

  it.each(cases)(
    'refuses %s with 400 and stores nothing',
    async (_, body, field, error) => {
      const cookie = await signIn('manager');
      const id = await shop();

      const response = await put(id, body, cookie);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error, field });
      expect(await stored(id)).toEqual({ ...OFF, milestone: null });
    },
  );

  it('refuses the first wrong field in order', async () => {
    const cookie = await signIn('manager');
    const id = await shop();

    const response = await put(
      id,
      {
        autoBuild: true,
        autoFix: false,
        milestone: '',
        maxRunning: 0,
        runnerLabels: 1,
      },
      cookie,
    );

    expect(await response.json()).toMatchObject({ field: 'milestone' });
  });
});
