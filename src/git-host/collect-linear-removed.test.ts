import { describe, expect, it } from 'vitest';
import { T0, T1, T2 } from '../test/git-host.ts';
import {
  collectLinear,
  linearProject,
  operations,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();

const READ_AFTER = [
  'FactoryDeckCycles',
  'FactoryDeckIssueBlockedBy',
  'FactoryDeckIssueBlocks',
];

const refs = async () => (await storedTickets(ctx)).map(({ ref }) => ref);

describe('an incremental Linear read', () => {
  it('removes the stored open tickets moved to another team, archived, deleted or out of the filters', async () => {
    await linearProject(
      ctx,
      {},
      { project: { id: 'project-web', name: 'Web app' }, label: 'factory' },
    );
    const web = { project: 'project-web', labels: ['factory'] };
    await collectLinear(
      ctx,
      workspace([
        ticket(1, web),
        ticket(2, web),
        ticket(3, web),
        ticket(4, web),
        ticket(5, web),
        ticket(6, web),
        ticket(7, { ...web, state: 'Done', completedAt: T0 }),
      ]),
      T1,
    );
    expect(await refs()).toEqual([
      'ENG-1',
      'ENG-2',
      'ENG-3',
      'ENG-4',
      'ENG-5',
      'ENG-6',
      'ENG-7',
    ]);
    const { calls } = await collectLinear(
      ctx,
      workspace([
        ticket(1, web),
        ticket(2, { ...web, identifier: 'OPS-1', team: 'OPS', updatedAt: T2 }),
        ticket(3, { ...web, archivedAt: T2, updatedAt: T2 }),
        ticket(5, { labels: ['factory'], updatedAt: T2 }),
        ticket(6, { project: 'project-web', updatedAt: T2 }),
      ]),
      T2,
    );
    expect(operations(calls)).toEqual([
      'FactoryDeckTeamStates',
      'FactoryDeckIssues',
      'FactoryDeckIssuesAgain',
      ...READ_AFTER,
    ]);
    expect(calls[2]?.variables['filter']).toEqual({
      team: { key: { eq: 'ENG' } },
      number: { in: [1, 2, 3, 4, 5, 6] },
    });
    expect(await refs()).toEqual(['ENG-1', 'ENG-7']);
  });

  it('replaces the old reference of a ticket whose identifier changed', async () => {
    await linearProject(ctx);
    await collectLinear(ctx, workspace([ticket(1), ticket(2)]), T1);
    await collectLinear(
      ctx,
      workspace([
        ticket(1),
        ticket(2, { identifier: 'ENG-9', id: 'issue-2', updatedAt: T2 }),
      ]),
      T2,
    );
    expect(await refs()).toEqual(['ENG-1', 'ENG-9']);
  });

  it('sends no re-read when every stored open ticket came back', async () => {
    await linearProject(ctx);
    await collectLinear(ctx, workspace([ticket(1)]), T1);
    const { calls } = await collectLinear(
      ctx,
      workspace([ticket(1, { updatedAt: T2 })]),
      T2,
    );
    expect(operations(calls)).toEqual([
      'FactoryDeckTeamStates',
      'FactoryDeckIssues',
      ...READ_AFTER,
    ]);
  });
});
