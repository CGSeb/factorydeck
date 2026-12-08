import { describe, expect, it } from 'vitest';
import type { FakeLinearData } from '../demo/fake-linear.ts';
import { operations, ticket, workspace } from '../test/linear-collect.ts';
import { linearReaderOn } from '../test/linear-reader.ts';
import { cycleMilestone } from './linear-cycles.ts';

type Cycle = {
  number: number;
  name?: string | null;
  endsAt: string;
  completedAt?: string | null;
};

function withCycles(
  eng: Cycle[],
  ops: Cycle[] = [],
  issues: FakeLinearData['issues'] = [],
): FakeLinearData {
  const data = workspace(issues);
  return {
    ...data,
    teams: data.teams.map((team) => ({
      ...team,
      cycles: team.key === 'ENG' ? eng : ops,
    })),
  };
}

describe('the cycles of a Linear issue reader', () => {
  it('reads each cycle of the team as a milestone', async () => {
    const { reader, calls } = linearReaderOn(
      withCycles(
        [
          {
            number: 1,
            name: 'Sprint one',
            endsAt: '2026-03-01T12:00:00.000Z',
            completedAt: '2026-03-01T12:00:00.000Z',
          },
          { number: 2, name: null, endsAt: '2026-03-15T23:30:00-05:00' },
          { number: 3, name: '  ', endsAt: '2026-03-29T00:00:00.000Z' },
        ],
        [{ number: 9, name: 'Ops cycle', endsAt: '2026-03-15T00:00:00Z' }],
      ),
    );
    expect(await reader.milestones()).toEqual([
      { id: 1, title: 'Sprint one', state: 'closed', dueOn: '2026-03-01' },
      { id: 2, title: 'Cycle 2', state: 'open', dueOn: '2026-03-16' },
      { id: 3, title: 'Cycle 3', state: 'open', dueOn: '2026-03-29' },
    ]);
    expect(operations(calls)).toEqual(['FactoryDeckCycles']);
    expect(calls[0]?.variables).toMatchObject({
      filter: { team: { key: { eq: 'ENG' } } },
      first: 50,
    });
  });

  it('follows every page of cycles', async () => {
    const { reader, calls } = linearReaderOn(
      withCycles(
        Array.from({ length: 120 }, (_, index) => ({
          number: index + 1,
          endsAt: '2026-03-15T00:00:00Z',
        })),
      ),
    );
    expect(await reader.milestones()).toHaveLength(120);
    expect(calls).toHaveLength(3);
  });

  it('skips a cycle without a number and reads no date from a bad one', () => {
    expect(cycleMilestone({ number: 0, endsAt: '2026-03-15T00:00:00Z' })).toBe(
      undefined,
    );
    expect(cycleMilestone({ number: 4, name: 'Next', endsAt: 'soon' })).toEqual(
      { id: 4, title: 'Next', state: 'open', dueOn: null },
    );
  });

  it('gives an issue the number of its cycle, or no milestone without one', async () => {
    const { reader } = linearReaderOn(
      withCycles(
        [{ number: 2, endsAt: '2026-03-15T00:00:00Z' }],
        [],
        [ticket(1, { cycle: 2 }), ticket(2)],
      ),
    );
    expect(
      (await reader.issues(null)).map(({ milestone }) => milestone),
    ).toEqual([2, null]);
  });
});
