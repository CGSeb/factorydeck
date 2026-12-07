import { describe, expect, it } from 'vitest';
import { fakeLinear } from '../demo/fake-linear.ts';
import { T0, T1, T2 } from '../test/git-host.ts';
import { operations, ticket, workspace } from '../test/linear-collect.ts';
import { linearClient } from './linear-client.ts';
import { type LinearFilters, linearIssueReader } from './linear-issues.ts';
import type { LinearRequest } from './linear.ts';

const MAPPED = new Set(['Ready for agent']);
const ENG: LinearFilters = { team: 'ENG', project: null, label: null };

function readerOf(
  issues: Parameters<typeof workspace>[0],
  filters: LinearFilters = ENG,
) {
  const calls: LinearRequest[] = [];
  const fake = fakeLinear(workspace(issues));
  const client = linearClient({
    transport: (request) => {
      calls.push(request);
      return fake(request);
    },
    key: 'lin_api_demo_factorydeck',
  });
  return {
    calls,
    reader: linearIssueReader({ client, filters, mapped: MAPPED }),
  };
}

const refs = (rows: { number: number | null; ref?: string }[]) =>
  rows.map((row) => ('ref' in row ? row.ref : String(row.number)));

describe('linearIssueReader', () => {
  it('follows every page of 50 issues, oldest update first', async () => {
    const many = Array.from({ length: 120 }, (_, index) =>
      ticket(index + 1, {
        updatedAt: new Date(
          Date.parse(T0) + (120 - index) * 1000,
        ).toISOString(),
      }),
    );
    const { calls, reader } = readerOf(many);
    const read = await reader.issues(null);
    expect(read).toHaveLength(120);
    expect(refs(read).slice(0, 2)).toEqual(['ENG-120', 'ENG-119']);
    expect(operations(calls)).toEqual([
      'FactoryDeckIssues',
      'FactoryDeckIssues',
      'FactoryDeckIssues',
    ]);
    expect(calls.map(({ variables }) => variables['after'])).toEqual([
      null,
      '50',
      '100',
    ]);
    expect(calls.every(({ variables }) => variables['first'] === 50)).toBe(
      true,
    );
  });

  it("follows every page of an issue's history", async () => {
    const history = Array.from({ length: 120 }, (_, index) => ({
      createdAt: new Date(Date.parse(T1) + index * 1000).toISOString(),
      from: index % 2 === 0 ? 'Todo' : 'Ready for agent',
      to: index % 2 === 0 ? 'Ready for agent' : 'Todo',
    }));
    const { calls, reader } = readerOf([ticket(1, { history })]);
    const [read] = await reader.issues(null);
    expect(read?.labelEvents).toHaveLength(120);
    expect(operations(calls)).toEqual([
      'FactoryDeckIssues',
      'FactoryDeckIssueHistory',
      'FactoryDeckIssueHistory',
    ]);
    expect(calls[0]?.variables).toMatchObject({ history: 20 });
    expect(calls[1]?.variables).toMatchObject({
      id: 'issue-1',
      first: 50,
      after: '20',
    });
    expect(calls[2]?.variables).toMatchObject({ after: '70' });
  });

  it('reads the issues of the team, Linear project and label, without archived ones', async () => {
    const { calls, reader } = readerOf(
      [
        ticket(1, { project: 'project-web', labels: ['factory'] }),
        ticket(2, { project: 'project-web' }),
        ticket(3, { labels: ['factory'] }),
        ticket(4, {
          project: 'project-web',
          labels: ['factory'],
          archivedAt: T1,
        }),
        ticket(5, {
          identifier: 'OPS-5',
          team: 'OPS',
          project: 'project-web',
          labels: ['factory'],
        }),
      ],
      { team: 'ENG', project: 'project-web', label: 'factory' },
    );
    expect(refs(await reader.issues(new Date(T0)))).toEqual(['ENG-1']);
    expect(calls[0]?.variables['filter']).toEqual({
      team: { key: { eq: 'ENG' } },
      project: { id: { eq: 'project-web' } },
      labels: { some: { name: { eq: 'factory' } } },
      updatedAt: { gte: new Date(T0).toISOString() },
    });
  });

  it('removes the stored open tickets that are gone, archived or no longer match', async () => {
    const { calls, reader } = readerOf(
      [
        ticket(1, { project: 'project-web', labels: ['factory'] }),
        ticket(2, { project: 'project-web' }),
        ticket(3, { labels: ['factory'] }),
        ticket(4, {
          project: 'project-web',
          labels: ['factory'],
          archivedAt: T2,
        }),
        ticket(5, { identifier: 'OPS-1', team: 'OPS' }),
      ],
      { team: 'ENG', project: 'project-web', label: 'factory' },
    );
    expect(
      await reader.removedIssues?.([
        'ENG-1',
        'ENG-2',
        'ENG-3',
        'ENG-4',
        'ENG-5',
        'ENG-9',
      ]),
    ).toEqual(['ENG-2', 'ENG-3', 'ENG-4', 'ENG-5', 'ENG-9']);
    expect(operations(calls)).toEqual(['FactoryDeckIssuesAgain']);
    expect(calls[0]?.variables).toMatchObject({
      filter: {
        team: { key: { eq: 'ENG' } },
        number: { in: [1, 2, 3, 4, 5, 9] },
      },
      first: 50,
    });
  });

  it('reads the stored open tickets again by 50', async () => {
    const stored = Array.from(
      { length: 120 },
      (_, index) => `ENG-${String(index + 1)}`,
    );
    const { calls, reader } = readerOf(
      Array.from({ length: 120 }, (_, index) => ticket(index + 1)),
    );
    expect(await reader.removedIssues?.(stored)).toEqual([]);
    expect(
      calls.map(({ variables }) => {
        const filter = variables['filter'] as { number: { in: number[] } };
        return filter.number.in.length;
      }),
    ).toEqual([50, 50, 20]);
  });

  it('stores no milestone and no blocker', async () => {
    const { reader } = readerOf([]);
    expect(await reader.milestones()).toEqual([]);
    expect(await reader.blockers({ since: null, closedUpdated: false })).toBe(
      null,
    );
  });
});
