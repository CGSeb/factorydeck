import { describe, expect, it } from 'vitest';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { T0, T1, T2, addProject, ghIssue } from '../test/git-host.ts';
import {
  STATUSES,
  collectLinear,
  linearFactory,
  linearProject,
  operations,
  storedProject,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { issueDetail } from './query.ts';

const ctx = outcomeContext();

const READ_AFTER = [
  'FactoryDeckCycles',
  'FactoryDeckIssueBlockedBy',
  'FactoryDeckIssueBlocks',
];

const T3 = '2026-03-08T10:00:00Z';

describe('a project on a Linear connection', () => {
  it('stores each Linear ticket as a collected issue on a full read', async () => {
    await linearProject(ctx);
    const { calls } = await collectLinear(
      ctx,
      workspace([
        ticket(1, {
          title: 'Export button',
          state: 'Ready for agent',
          labels: ['spec', 'factory'],
          assignee: { name: 'Ada Lovelace', displayName: 'ada' },
          createdAt: T0,
          updatedAt: T1,
          history: [{ createdAt: T1, from: 'Todo', to: 'Ready for agent' }],
        }),
      ]),
    );
    expect(operations(calls)).toEqual([
      'FactoryDeckTeamStates',
      'FactoryDeckIssues',
      ...READ_AFTER,
    ]);
    expect(calls.every(({ key }) => key === 'lin_api_demo_factorydeck')).toBe(
      true,
    );
    const [stored] = await storedTickets(ctx);
    expect(stored).toMatchObject({
      ref: 'ENG-1',
      number: null,
      title: 'Export button',
      state: 'open',
      labels: [
        { name: 'spec', color: '#26b5ce' },
        { name: 'factory', color: '#5e6ad2' },
        { name: 'Ready for agent', color: '#4ea7fc' },
      ],
      url: 'https://linear.app/example/issue/ENG-1',
      createdAt: new Date(T0),
      updatedAt: new Date(T1),
      closedAt: null,
      assignees: [{ login: 'ada', name: 'Ada Lovelace' }],
      ready: [{ added: true, at: new Date(T1).toISOString() }],
      needsSpec: [],
      milestone: null,
      blockedBy: [],
    });
    expect(await storedProject(ctx)).toMatchObject({
      syncedFrom: new Date(T2),
      error: null,
      errorTracker: null,
      historyRead: true,
      readyRead: true,
      blockersRead: true,
    });
  });

  it('shows a ticket in a mapped status at the stage that status maps to', async () => {
    const root = await linearProject(ctx);
    await collectLinear(
      ctx,
      workspace([
        ticket(1, { state: 'Ready for agent', labels: ['spec'] }),
        ticket(2, { state: 'Needs spec', labels: ['spec'] }),
        ticket(3, { state: 'Todo', labels: ['spec'] }),
      ]),
    );
    const stage = async (ref: string) =>
      (await issueDetail(ctx.db(), root, ref))?.outcome.stage;
    expect(await stage('ENG-1')).toBe('ready');
    expect(await stage('ENG-2')).toBe('needs-spec');
    expect(await stage('ENG-3')).toBe('open');
  });

  it('reads only the changes on the next run, then a ticket moved to Ready for agent', async () => {
    const root = await linearProject(ctx);
    const first = [
      ticket(1, { updatedAt: T0 }),
      ticket(2, { updatedAt: T0, state: 'Done', completedAt: T1 }),
    ];
    await collectLinear(ctx, workspace(first), T1);
    const moved = ticket(1, {
      state: 'Ready for agent',
      updatedAt: T2,
      history: [{ createdAt: T2, from: 'Todo', to: 'Ready for agent' }],
    });
    const { calls } = await collectLinear(
      ctx,
      workspace([moved, first[1] ?? ticket(2)]),
      T3,
    );
    const issues = calls.find(({ query }) =>
      query.startsWith('query FactoryDeckIssues('),
    );
    expect(issues?.variables['filter']).toEqual({
      team: { key: { eq: 'ENG' } },
      updatedAt: { gte: new Date(T1).toISOString() },
    });
    expect(operations(calls)).toEqual([
      'FactoryDeckTeamStates',
      'FactoryDeckIssues',
      ...READ_AFTER,
    ]);
    expect((await issueDetail(ctx.db(), root, 'ENG-1'))?.outcome.stage).toBe(
      'ready',
    );
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual([
      'ENG-1',
      'ENG-2',
    ]);
    expect((await storedProject(ctx))?.syncedFrom).toEqual(new Date(T3));
  });

  it('reads in full again when the flow-state mapping of factory.yml changes', async () => {
    const root = await linearProject(ctx);
    await collectLinear(ctx, workspace([ticket(1)]), T1);
    await writeFakeGitHostData(root, {
      ...githubData([], []),
      remoteFactory: linearFactory({ states: { ...STATUSES, ready: 'Todo' } }),
    });
    const { calls } = await collectLinear(ctx, workspace([ticket(1)]), T2);
    const issues = calls.find(({ query }) =>
      query.startsWith('query FactoryDeckIssues('),
    );
    expect(issues?.variables['filter']).toEqual({
      team: { key: { eq: 'ENG' } },
    });
    expect((await issueDetail(ctx.db(), root, 'ENG-1'))?.outcome.stage).toBe(
      'ready',
    );
  });

  it('reads a project without a connection from the git host, with no Linear call', async () => {
    await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(7, T1)], []),
      remoteFactory: linearFactory(),
    });
    const { calls } = await collectLinear(ctx, workspace([ticket(1)]));
    expect(calls).toEqual([]);
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual(['7']);
  });
});
