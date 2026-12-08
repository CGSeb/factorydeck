import { describe, expect, it } from 'vitest';
import { fakeLinear } from '../demo/fake-linear.ts';
import type { FakeLinearIssue } from '../demo/fake-linear-issues.ts';
import { T0, T1 } from '../test/git-host.ts';
import { operations, ticket, workspace } from '../test/linear-collect.ts';
import { ENG, MAPPED, readerOf } from '../test/linear-reader.ts';
import { linearClient } from './linear-client.ts';
import { linearIssueReader } from './linear-issues.ts';
import type { LinearAnswer, LinearRequest } from './linear.ts';

const FULL = { since: null, closedUpdated: false };

const blocks = (...to: string[]) =>
  to.map((ref) => ({ type: 'blocks', to: ref }));

async function blockedBy(
  issues: FakeLinearIssue[],
): Promise<Record<string, string[]>> {
  const { reader } = readerOf(issues);
  await reader.issues(null);
  const read = await reader.blockers(FULL);
  return Object.fromEntries(read?.blockedBy ?? []);
}

function without(side: 'relations' | 'inverseRelations') {
  return (answer: LinearAnswer): LinearAnswer => {
    const body = answer.body as {
      data?: { issues?: { nodes?: Record<string, unknown>[] } };
    };
    for (const node of body.data?.issues?.nodes ?? []) {
      if (side in node) node[side] = { nodes: [] };
    }
    return answer;
  };
}

function oneSidedReader(
  issues: FakeLinearIssue[],
  strip: (answer: LinearAnswer) => LinearAnswer,
) {
  const fake = fakeLinear(workspace(issues));
  const client = linearClient({
    transport: async (request: LinearRequest) => strip(await fake(request)),
    key: 'lin_api_demo_factorydeck',
  });
  return linearIssueReader({ client, filters: ENG, mapped: MAPPED });
}

describe('the blockers of a Linear issue reader', () => {
  it('reads blocks relations from the blocked ticket and from the blocker', async () => {
    const issues = [
      ticket(1),
      ticket(2, { relations: blocks('ENG-1') }),
      ticket(3, { relations: blocks('ENG-1') }),
    ];
    for (const side of ['relations', 'inverseRelations'] as const) {
      const reader = oneSidedReader(issues, without(side));
      await reader.issues(null);
      const read = await reader.blockers(FULL);
      expect(read?.storedOnly).toBe(true);
      expect(read?.blockedBy.get('ENG-1')).toEqual(['ENG-2', 'ENG-3']);
      expect(read?.blockedBy.get('ENG-2')).toEqual([]);
    }
  });

  it('keeps the order Linear gives, each blocker once, without a self link or another relation', async () => {
    expect(
      await blockedBy([
        ticket(1, { relations: blocks('ENG-1') }),
        ticket(5, {
          relations: [
            { type: 'related', to: 'ENG-1' },
            ...blocks('ENG-1', 'ENG-1'),
          ],
        }),
        ticket(3, {
          relations: [{ type: 'duplicate', to: 'ENG-5' }, ...blocks('ENG-1')],
        }),
        ticket(4, { relations: blocks('ENG-1') }),
      ]),
    ).toEqual({
      'ENG-1': ['ENG-5', 'ENG-3', 'ENG-4'],
      'ENG-3': [],
      'ENG-4': [],
      'ENG-5': [],
    });
  });

  it('gives a blocker outside the filters, for the collection to drop', async () => {
    expect(
      await blockedBy([
        ticket(1),
        ticket(2, {
          team: 'OPS',
          identifier: 'OPS-2',
          relations: blocks('ENG-1'),
        }),
      ]),
    ).toEqual({ 'ENG-1': ['OPS-2'] });
  });

  it('reads every ticket of the project by pages of 50 on a full read', async () => {
    const { reader, calls } = readerOf(
      Array.from({ length: 120 }, (_, index) => ticket(index + 1)),
    );
    await reader.issues(null);
    calls.length = 0;
    const read = await reader.blockers(FULL);
    expect(read?.blockedBy.size).toBe(120);
    expect(operations(calls)).toEqual([
      ...Array<string>(3).fill('FactoryDeckIssueBlockedBy'),
      ...Array<string>(3).fill('FactoryDeckIssueBlocks'),
    ]);
    expect(calls[0]?.variables).toMatchObject({
      filter: { team: { key: { eq: 'ENG' } } },
      first: 50,
    });
  });

  it('reads the open tickets and the closed tickets the run returned on an incremental read', async () => {
    const { reader, calls } = readerOf([
      ticket(1, { updatedAt: T0 }),
      ticket(2, { state: 'Done', updatedAt: T0 }),
      ticket(3, { state: 'Canceled', updatedAt: T1 }),
      ticket(4, { state: 'Duplicate', updatedAt: T1 }),
      ticket(5, { state: 'In Progress', updatedAt: T0 }),
    ]);
    const since = new Date(T1);
    await reader.issues(since);
    calls.length = 0;
    const read = await reader.blockers({ since, closedUpdated: true });
    expect([...(read?.blockedBy.keys() ?? [])].sort()).toEqual([
      'ENG-1',
      'ENG-3',
      'ENG-4',
      'ENG-5',
    ]);
    expect(calls.map(({ variables }) => variables['filter'])).toEqual([
      {
        team: { key: { eq: 'ENG' } },
        state: { type: { nin: ['completed', 'canceled', 'duplicate'] } },
      },
      { team: { key: { eq: 'ENG' } }, number: { in: [3, 4] } },
      {
        team: { key: { eq: 'ENG' } },
        state: { type: { nin: ['completed', 'canceled', 'duplicate'] } },
      },
      { team: { key: { eq: 'ENG' } }, number: { in: [3, 4] } },
    ]);
  });
});
