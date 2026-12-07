import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEMO_LINEAR,
  DEMO_LINEAR_KEY,
  type FakeLinearData,
  fakeLinear,
} from '../demo/fake-linear.ts';
import {
  LINEAR_TIMEOUT_MS,
  type LinearAnswer,
  type LinearRequest,
  type LinearTransport,
  UNREACHABLE,
} from './linear.ts';
import {
  OPTIONS_LIMIT,
  OPTIONS_PAGE_SIZE,
  readLinearOptions,
} from './linear-options.ts';

afterEach(() => {
  vi.useRealTimers();
});

function recorded(data: FakeLinearData): {
  calls: LinearRequest[];
  transport: LinearTransport;
} {
  const calls: LinearRequest[] = [];
  const fake = fakeLinear(data);
  return {
    calls,
    transport: (request) => {
      calls.push(request);
      return fake(request);
    },
  };
}

function numbered(count: number, prefix: string): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix} ${String(index).padStart(4, '0')}`,
  );
}

function operation(request: LinearRequest): string | undefined {
  return /^query (\w+)/.exec(request.query)?.[1];
}

describe('readLinearOptions', () => {
  it('reads the teams, and the projects, labels and states of the team', async () => {
    const { transport, calls } = recorded(DEMO_LINEAR);
    expect(await readLinearOptions(transport, DEMO_LINEAR_KEY, 'ENG')).toEqual({
      status: 'ok',
      options: {
        teams: [
          { key: 'ENG', name: 'Engineering' },
          { key: 'OPS', name: 'Operations' },
        ],
        projects: [{ id: 'project-web', name: 'Web app' }],
        labels: [{ name: 'factory' }, { name: 'web' }],
        states: [
          { name: 'Backlog', type: 'backlog' },
          { name: 'Canceled', type: 'canceled' },
          { name: 'Done', type: 'completed' },
          { name: 'In Progress', type: 'started' },
          { name: 'In Review', type: 'started' },
          { name: 'Todo', type: 'unstarted' },
        ],
      },
    });
    expect(calls.map(operation)).toEqual([
      'FactoryDeckTeams',
      'FactoryDeckTeamProjects',
      'FactoryDeckTeamStates',
      'FactoryDeckTeamLabels',
    ]);
    expect(calls.every(({ key }) => key === DEMO_LINEAR_KEY)).toBe(true);
    expect(calls[1]?.variables).toEqual({
      team: 'ENG',
      first: OPTIONS_PAGE_SIZE,
      after: null,
    });
  });

  it("leaves out another team's labels and projects", async () => {
    const { transport } = recorded(DEMO_LINEAR);
    expect(
      await readLinearOptions(transport, DEMO_LINEAR_KEY, 'OPS'),
    ).toMatchObject({
      status: 'ok',
      options: { projects: [], labels: [{ name: 'factory' }] },
    });
  });

  it('sorts each list by name, whatever the letter case', async () => {
    const { transport } = recorded({
      ...DEMO_LINEAR,
      teams: [
        { ...DEMO_LINEAR.teams[0]!, name: 'beta' },
        { ...DEMO_LINEAR.teams[1]!, name: 'Alpha' },
        {
          id: 'team-z',
          key: 'Z',
          name: 'Gamma',
          states: [
            { id: 's1', name: 'b', type: 'started' },
            { id: 's2', name: 'A', type: 'backlog' },
          ],
          projects: [
            { id: 'p1', name: 'zeta' },
            { id: 'p2', name: 'Eta' },
          ],
        },
      ],
      labels: [
        { name: 'bug', team: 'Z' },
        { name: 'Agent', team: null },
      ],
    });
    expect(await readLinearOptions(transport, DEMO_LINEAR_KEY, 'Z')).toEqual({
      status: 'ok',
      options: {
        teams: [
          { key: 'OPS', name: 'Alpha' },
          { key: 'ENG', name: 'beta' },
          { key: 'Z', name: 'Gamma' },
        ],
        projects: [
          { id: 'p2', name: 'Eta' },
          { id: 'p1', name: 'zeta' },
        ],
        labels: [{ name: 'Agent' }, { name: 'bug' }],
        states: [
          { name: 'A', type: 'backlog' },
          { name: 'b', type: 'started' },
        ],
      },
    });
  });

  it("follows Linear's pages of 250 beyond one page", async () => {
    const names = numbered(600, 'Project');
    const { transport, calls } = recorded({
      ...DEMO_LINEAR,
      teams: [
        {
          ...DEMO_LINEAR.teams[0]!,
          projects: names.map((name, index) => ({
            id: `p${String(index)}`,
            name,
          })),
        },
      ],
      labels: numbered(251, 'label').map((name) => ({ name, team: null })),
    });
    const read = await readLinearOptions(transport, DEMO_LINEAR_KEY, 'ENG');
    if (read.status !== 'ok') throw new Error('Not read');
    expect(read.options.projects.map(({ name }) => name)).toEqual(names);
    expect(read.options.labels).toHaveLength(251);
    const projectCalls = calls.filter(
      (call) => operation(call) === 'FactoryDeckTeamProjects',
    );
    expect(projectCalls.map(({ variables }) => variables['after'])).toEqual([
      null,
      '250',
      '500',
    ]);
    expect(
      calls.filter((call) => operation(call) === 'FactoryDeckTeamLabels'),
    ).toHaveLength(2);
  });

  it('stops at 1,000 items without an error', async () => {
    const teams = numbered(1_200, 'Team').map((name, index) => ({
      id: `t${String(index)}`,
      key: `T${String(index)}`,
      name,
      states: [],
      projects: [],
    }));
    const { transport, calls } = recorded({ ...DEMO_LINEAR, teams });
    const read = await readLinearOptions(transport, DEMO_LINEAR_KEY, 'T5');
    if (read.status !== 'ok') throw new Error('Not read');
    expect(read.options.teams).toHaveLength(OPTIONS_LIMIT);
    expect(read.options.teams.at(-1)).toEqual({
      key: 'T999',
      name: 'Team 0999',
    });
    expect(
      calls.filter((call) => operation(call) === 'FactoryDeckTeams'),
    ).toHaveLength(4);
  });

  it('stops when Linear gives no cursor for the next page', async () => {
    const calls: LinearRequest[] = [];
    const page = {
      nodes: [{ key: 'ENG', name: 'Engineering' }],
      pageInfo: { hasNextPage: true, endCursor: null },
    };
    const transport: LinearTransport = (request) => {
      calls.push(request);
      return Promise.resolve({
        status: 200,
        headers: {},
        body: {
          data: {
            viewer: { id: 'u' },
            teams: { nodes: [{ key: 'ENG', projects: page, states: page }] },
            issueLabels: page,
            ...(operation(request) === 'FactoryDeckTeams'
              ? { teams: page }
              : {}),
          },
        },
      });
    };
    expect(
      await readLinearOptions(transport, DEMO_LINEAR_KEY, 'ENG'),
    ).toMatchObject({ status: 'ok' });
    expect(calls).toHaveLength(4);
  });

  it('refuses a team the key cannot read', async () => {
    const { transport, calls } = recorded(DEMO_LINEAR);
    expect(await readLinearOptions(transport, DEMO_LINEAR_KEY, 'QA')).toEqual({
      status: 'refused',
      error: 'NO_TEAM',
      message: 'Linear has no team QA that this key can read.',
    });
    expect(calls).toHaveLength(2);
  });

  it("answers Linear's refusals, and unreachable for an answer it cannot read", async () => {
    const { transport } = recorded(DEMO_LINEAR);
    expect(
      await readLinearOptions(transport, 'lin_other', 'ENG'),
    ).toMatchObject({ status: 'refused', error: 'BAD_TOKEN' });
    const answers: [LinearAnswer, unknown][] = [
      [{ status: 429, headers: {}, body: {} }, { error: 'RATE_LIMITED' }],
      [{ status: 500, headers: {}, body: {} }, UNREACHABLE],
      [{ status: 200, headers: {}, body: { data: {} } }, UNREACHABLE],
      [
        { status: 200, headers: {}, body: { data: { viewer: { id: 'u' } } } },
        UNREACHABLE,
      ],
    ];
    for (const [answer, expected] of answers) {
      expect(
        await readLinearOptions(
          () => Promise.resolve(answer),
          DEMO_LINEAR_KEY,
          'ENG',
        ),
      ).toMatchObject(expected as object);
    }
    expect(
      await readLinearOptions(
        () => Promise.reject(new Error('offline')),
        DEMO_LINEAR_KEY,
        'ENG',
      ),
    ).toEqual(UNREACHABLE);
  });

  it('answers unreachable when a later page fails', async () => {
    const fake = fakeLinear(DEMO_LINEAR);
    let count = 0;
    const transport: LinearTransport = (request) => {
      count += 1;
      return count === 3
        ? Promise.resolve({ status: 502, headers: {}, body: undefined })
        : fake(request);
    };
    expect(await readLinearOptions(transport, DEMO_LINEAR_KEY, 'ENG')).toEqual(
      UNREACHABLE,
    );
  });

  it('gives each request 10 seconds', async () => {
    vi.useFakeTimers();
    const fake = fakeLinear(DEMO_LINEAR);
    const signals: AbortSignal[] = [];
    let settled = false;
    const read = readLinearOptions(
      (request) => {
        signals.push(request.signal);
        return operation(request) === 'FactoryDeckTeamStates'
          ? new Promise<LinearAnswer>(() => undefined)
          : fake(request);
      },
      DEMO_LINEAR_KEY,
      'ENG',
    ).then((result) => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(LINEAR_TIMEOUT_MS - 1);
    expect(signals).toHaveLength(3);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await read).toEqual(UNREACHABLE);
    expect(signals[2]?.aborted).toBe(true);
  });
});
