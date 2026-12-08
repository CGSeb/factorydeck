import { asc } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostMilestone } from '../db/schema.ts';
import { type FakeLinearData, fakeLinear } from '../demo/fake-linear.ts';
import type { FakeLinearIssue } from '../demo/fake-linear-issues.ts';
import { listFeatures } from '../features/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { T0, T1, T2 } from '../test/git-host.ts';
import {
  collectLinear,
  collectWith,
  linearProject,
  storedProject,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';
import type { LinearAnswer, LinearTransport } from '../trackers/linear.ts';
import { NO_MILESTONE } from './issue-milestones.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';

const blocks = (...to: string[]) =>
  to.map((ref) => ({ type: 'blocks', to: ref }));

type Cycle = NonNullable<FakeLinearData['teams'][number]['cycles']>[number];

function withCycles(
  issues: FakeLinearIssue[],
  cycles: Cycle[],
): FakeLinearData {
  const data = workspace(issues);
  return {
    ...data,
    teams: data.teams.map((team) =>
      team.key === 'ENG' ? { ...team, cycles } : team,
    ),
  };
}

async function blockedBy(): Promise<Record<string, string[]>> {
  return Object.fromEntries(
    (await storedTickets(ctx)).map(({ ref, blockedBy: refs }) => [ref, refs]),
  );
}

function endless(operation: string, connection: string): LinearTransport {
  let sent = 0;
  return async (request) => {
    sent += 1;
    const answer = await fakeLinear(withCycles([ticket(1)], []))(request);
    if (!request.query.startsWith(`query ${operation}(`)) return answer;
    const page: LinearAnswer = {
      ...answer,
      body: {
        data: {
          [connection]: {
            nodes: [],
            pageInfo: { hasNextPage: true, endCursor: String(sent) },
          },
        },
      },
    };
    return page;
  };
}

describe('the blockers of a Linear project', () => {
  it('keeps only blockers that are tickets of the project', async () => {
    await linearProject(ctx, { label: 'factory' }, { label: 'factory' });
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { labels: ['factory'] }),
        ticket(2, { labels: ['factory'], relations: blocks('ENG-1') }),
        ticket(3, { relations: blocks('ENG-1') }),
        ticket(4, {
          team: 'OPS',
          identifier: 'OPS-4',
          labels: ['factory'],
          relations: blocks('ENG-1'),
        }),
      ]),
    );
    expect(await blockedBy()).toEqual({ 'ENG-1': ['ENG-2'], 'ENG-2': [] });
  });

  it('keeps a blocker already stored for the project, though this run did not return it', async () => {
    await linearProject(ctx);
    const done = ticket(2, { state: 'Done', updatedAt: T0, completedAt: T0 });
    await collectLinear(ctx, workspace([ticket(1), done]), T1);
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { updatedAt: T2 }),
        { ...done, relations: blocks('ENG-1') },
      ]),
      T3,
    );
    expect(await blockedBy()).toEqual({ 'ENG-1': ['ENG-2'], 'ENG-2': [] });
  });

  it('keeps the blockers of a closed ticket not updated since the last run', async () => {
    await linearProject(ctx);
    const closed = ticket(5, { state: 'Done', updatedAt: T0, completedAt: T0 });
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { relations: blocks('ENG-5', 'ENG-6') }),
        closed,
        ticket(6),
      ]),
      T1,
    );
    expect(await blockedBy()).toMatchObject({
      'ENG-5': ['ENG-1'],
      'ENG-6': ['ENG-1'],
    });
    await collectLinear(ctx, workspace([ticket(1), closed, ticket(6)]), T3);
    expect(await blockedBy()).toEqual({
      'ENG-1': [],
      'ENG-5': ['ENG-1'],
      'ENG-6': [],
    });
  });

  it('stores at most 50 blockers, counted after those outside the project are dropped', async () => {
    await linearProject(ctx);
    const outside = [1, 2, 3].map((number) =>
      ticket(number, {
        team: 'OPS',
        identifier: `OPS-${String(number)}`,
        relations: blocks('ENG-1'),
      }),
    );
    const inside = Array.from({ length: 60 }, (_, index) =>
      ticket(index + 2, { relations: blocks('ENG-1') }),
    );
    await collectLinear(ctx, workspace([...outside, ticket(1), ...inside]));
    expect((await blockedBy())['ENG-1']).toEqual(
      Array.from({ length: 50 }, (_, index) => `ENG-${String(index + 2)}`),
    );
  });
});

describe('the cycles of a Linear project', () => {
  it('stores the cycles of the team as milestones, replaced at each run', async () => {
    await linearProject(ctx);
    const cycles = async () =>
      ctx
        .db()
        .select()
        .from(gitHostMilestone)
        .orderBy(asc(gitHostMilestone.id));
    await collectLinear(
      ctx,
      withCycles(
        [],
        [
          {
            number: 1,
            name: 'Kickoff',
            endsAt: '2026-03-01T00:00:00Z',
            completedAt: '2026-03-01T00:00:00Z',
          },
          { number: 2, name: null, endsAt: '2026-03-15T00:00:00Z' },
        ],
      ),
      T1,
    );
    expect(
      (await cycles()).map(({ id, title, state, dueOn }) => ({
        id,
        title,
        state,
        dueOn,
      })),
    ).toEqual([
      { id: 1, title: 'Kickoff', state: 'closed', dueOn: '2026-03-01' },
      { id: 2, title: 'Cycle 2', state: 'open', dueOn: '2026-03-15' },
    ]);
    await collectLinear(
      ctx,
      withCycles([], [{ number: 3, endsAt: '2026-03-29T00:00:00Z' }]),
      T3,
    );
    expect((await cycles()).map(({ title }) => title)).toEqual(['Cycle 3']);
    expect(await storedProject(ctx)).toMatchObject({
      milestonesRead: true,
      blockersRead: true,
    });
  });

  it('filters the features list by the title of a cycle', async () => {
    await linearProject(ctx);
    await collectLinear(
      ctx,
      withCycles(
        [ticket(1, { cycle: 2 }), ticket(2), ticket(3, { cycle: 1 })],
        [
          { number: 1, name: 'Kickoff', endsAt: '2026-03-01T00:00:00Z' },
          { number: 2, name: null, endsAt: '2026-03-15T00:00:00Z' },
        ],
      ),
    );
    const listed = async (milestone: string) =>
      (
        await listFeatures(
          ctx.db(),
          {
            period: 'all',
            timeZone: 'UTC',
            milestone,
            now: new Date(T3),
          },
          DEFAULT_CONFIG,
        )
      ).rows.map(({ reference }) => reference);
    expect(await listed('Cycle 2')).toEqual(['ENG-1']);
    expect(await listed('Kickoff')).toEqual(['ENG-3']);
    expect(await listed(NO_MILESTONE)).toEqual(['ENG-2']);
  });
});

describe('the request cap of a Linear run', () => {
  it.each([
    ['cycles', 'FactoryDeckCycles', 'cycles'],
    ['blockers', 'FactoryDeckIssueBlockedBy', 'issues'],
  ])(
    'counts the %s reads in the 400 requests of a run',
    async (_name, operation, connection) => {
      await linearProject(ctx);
      const { result, calls } = await collectWith(
        ctx,
        endless(operation, connection),
      );
      expect(result.failures.map(({ reason }) => reason)).toEqual([
        'Linear has more tickets than one collection reads (400 requests); add a Linear project or label filter.',
      ]);
      expect(calls).toHaveLength(400);
    },
  );
});
