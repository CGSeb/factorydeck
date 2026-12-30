import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cliConnection,
  gitHostMilestone,
  gitHostProject,
  project,
  runner,
} from '../db/schema.ts';
import {
  type AuthHarness,
  START,
  authHarness,
  get,
  signedIn,
} from '../test/auth-app.ts';

let h: AuthHarness;
let cookie: string;
let accountId: number;

beforeEach(async () => {
  h = await authHarness({ linkRoots: false });
  accountId = await h.addAccount('ada@example.test', {
    role: 'manager',
    name: 'Ada',
  });
  cookie = await signedIn(h.app(), 'ada@example.test');
});

afterEach(async () => {
  await h.close();
});

const SHOP = 'github.com/owner/shop';
const OTHER = 'github.com/owner/other';

async function addProject(remote: string, slug: string): Promise<number> {
  const [row] = await h.db
    .insert(project)
    .values({ name: slug, slug, remote, createdAt: START })
    .returning({ id: project.id });
  return row?.id ?? 0;
}

interface Listed {
  slug: string;
  automation: Record<string, unknown>;
  milestones: unknown[];
}

async function listed(slug: string): Promise<Listed | undefined> {
  const response = await get(h.app(), '/api/admin/projects', cookie);
  const body = (await response.json()) as { projects: Listed[] };
  return body.projects.find((item) => item.slug === slug);
}

async function addRunner(
  name: string,
  agents: string[],
  labels: string[],
  lastSeenAt = START,
): Promise<void> {
  const [connection] = await h.db
    .insert(cliConnection)
    .values({
      accountId,
      machine: name,
      tokenHash: `hash-${name}`,
      createdAt: START,
      lastUsedAt: START,
    })
    .returning({ id: cliConnection.id });
  await h.db.insert(runner).values({
    connectionId: connection?.id ?? 0,
    instance: `instance-${name.padEnd(12, '0')}`,
    name,
    version: '2.2.0',
    agents,
    labels,
    slots: 1,
    startedAt: START,
    lastSeenAt,
  });
}

function put(id: number, body: object): Promise<Response> {
  return Promise.resolve(
    h.app().request(`/api/admin/projects/${String(id)}/automation`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    }),
  );
}

const SETTINGS = {
  autoBuild: true,
  autoFix: false,
  milestone: '2.1',
  maxRunning: 2,
  runnerLabels: ['gpu', 'linux'],
  priorityLabels: ['P0', 'needs fix'],
  model: 'gpt-5.5',
  effort: 'xhigh',
};

describe('GET /api/admin/projects automation', () => {
  it('lists the default automation of a new project and no milestones', async () => {
    await addProject(SHOP, 'shop');

    expect(await listed('shop')).toMatchObject({
      automation: {
        autoBuild: false,
        autoFix: false,
        milestone: null,
        maxRunning: null,
        runnerLabels: [],
        priorityLabels: [],
        model: null,
        effort: null,
        agent: 'claude-code',
        parallelWorkers: null,
        waitingFor: {
          agent: 'claude-code',
          labels: [],
          project: false,
          tracker: null,
        },
      },
      milestones: [],
    });
  });

  it('lists the saved settings, the parallel workers of the remote and the project agent', async () => {
    const id = await addProject(SHOP, 'shop');
    await h.db
      .insert(gitHostProject)
      .values({ remote: SHOP, agent: 'codex', parallelWorkers: 6 });
    await put(id, SETTINGS);

    expect((await listed('shop'))?.automation).toEqual({
      ...SETTINGS,
      agent: 'codex',
      parallelWorkers: 6,
      waitingFor: { agent: 'codex', labels: [], project: false, tracker: null },
    });
  });

  it('waits for labels until a single online runner holds the agent and every label', async () => {
    const id = await addProject(SHOP, 'shop');
    await put(id, SETTINGS);
    await addRunner('gpu-box', ['claude-code'], ['gpu']);
    await addRunner(
      'old-box',
      ['claude-code'],
      ['gpu', 'linux'],
      new Date(START.getTime() - 90_000),
    );

    expect((await listed('shop'))?.automation['waitingFor']).toEqual({
      agent: null,
      labels: ['linux'],
      project: false,
      tracker: null,
    });

    await addRunner('full-box', ['claude-code'], ['gpu', 'linux', 'x']);

    expect((await listed('shop'))?.automation['waitingFor']).toBeNull();
  });

  it('waits for the current role agents of the project on one runner', async () => {
    const id = await addProject(SHOP, 'shop');
    await h.db.insert(gitHostProject).values({
      remote: SHOP,
      agent: 'claude-code',
      roleAgents: ['claude-code', 'codex'],
    });
    await put(id, { ...SETTINGS, runnerLabels: [] });
    await addRunner('claude-box', ['claude-code'], []);
    await addRunner('codex-box', ['codex'], []);

    expect((await listed('shop'))?.automation['waitingFor']).toEqual({
      agent: 'codex',
      labels: [],
      project: false,
      tracker: null,
    });

    await h.db.update(gitHostProject).set({ roleAgents: [] });

    expect((await listed('shop'))?.automation['waitingFor']).toBeNull();
  });

  it('orders the milestones of the own remote: open by earliest due, then closed by latest due', async () => {
    await addProject(SHOP, 'shop');
    const rows = [
      { id: 1, title: 'v10', state: 'open', dueOn: null },
      { id: 2, title: 'v9', state: 'open', dueOn: null },
      { id: 3, title: 'Later', state: 'open', dueOn: '2026-05-01' },
      { id: 4, title: 'Soon', state: 'open', dueOn: '2026-04-01' },
      { id: 5, title: 'Old', state: 'closed', dueOn: '2026-01-01' },
      { id: 6, title: 'Recent', state: 'closed', dueOn: '2026-02-01' },
      { id: 7, title: 'Undated', state: 'closed', dueOn: null },
    ];
    await h.db
      .insert(gitHostMilestone)
      .values(rows.map((row) => ({ ...row, remote: SHOP })));
    await h.db.insert(gitHostMilestone).values({
      remote: OTHER,
      id: 1,
      title: 'Elsewhere',
      state: 'open',
      dueOn: null,
    });

    expect((await listed('shop'))?.milestones).toEqual([
      { title: 'Soon', state: 'open', dueOn: '2026-04-01' },
      { title: 'Later', state: 'open', dueOn: '2026-05-01' },
      { title: 'v10', state: 'open', dueOn: null },
      { title: 'v9', state: 'open', dueOn: null },
      { title: 'Recent', state: 'closed', dueOn: '2026-02-01' },
      { title: 'Old', state: 'closed', dueOn: '2026-01-01' },
      { title: 'Undated', state: 'closed', dueOn: null },
    ]);
  });

  it('keeps the automation through a change of remote, with the new remote defaults', async () => {
    const id = await addProject(SHOP, 'shop');
    await h.db.insert(gitHostProject).values([
      { remote: SHOP, parallelWorkers: 6 },
      { remote: OTHER, parallelWorkers: 2 },
    ]);
    await put(id, SETTINGS);

    const response = await Promise.resolve(
      h.app().request(`/api/admin/projects/${String(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ remote: `https://${OTHER}` }),
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      automation: { ...SETTINGS, parallelWorkers: 2 },
      milestones: [],
    });
  });
});
