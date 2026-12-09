import { describe, expect, it } from 'vitest';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { DEMO_JIRA_EMAIL, DEMO_JIRA_SITE } from '../demo/fake-jira.ts';
import { T0, T1, T2, addProject, ghIssue } from '../test/git-host.ts';
import {
  FLOW,
  bodiesOf,
  change,
  collectJira,
  jiraFactory,
  jiraProject,
  jiraSite,
  jiraTicket,
  requestsOf,
} from '../test/jira-collect.ts';
import { storedProject, storedTickets } from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { issueDetail } from './query.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';
const SEARCH = '/rest/api/3/search/jql';

const FIRST_READ = [
  'GET /rest/api/3/project/ABC',
  'GET /rest/api/3/project/ABC/statuses',
  `POST ${SEARCH}`,
  'POST /rest/api/3/changelog/bulkfetch',
  'GET /rest/api/3/project/ABC/version',
];

describe('a project on a Jira connection', () => {
  it('stores each Jira ticket as a collected issue on a full read', async () => {
    await jiraProject(ctx);
    const { calls } = await collectJira(
      ctx,
      jiraSite([
        jiraTicket(1, {
          summary: 'Export button',
          status: 'Ready for agent',
          labels: ['spec', 'factory'],
          assignee: 'Ada Lovelace',
          created: '2026-03-01T11:00:00.000+0100',
          updated: T1,
          changelog: [change('100', T1, 'To Do', 'Ready for agent')],
        }),
      ]),
    );
    expect(requestsOf(calls)).toEqual(FIRST_READ);
    expect(
      calls.every(
        ({ site, email, token }) =>
          site === DEMO_JIRA_SITE &&
          email === DEMO_JIRA_EMAIL &&
          token === 'jira_api_demo_factorydeck',
      ),
    ).toBe(true);
    expect(bodiesOf(calls, SEARCH)).toEqual([
      {
        jql: 'project = "ABC" ORDER BY updated ASC, key ASC',
        fields: [
          'summary',
          'status',
          'labels',
          'assignee',
          'created',
          'updated',
          'statuscategorychangedate',
          'project',
          'issuelinks',
          'fixVersions',
        ],
        maxResults: 100,
      },
    ]);
    expect(bodiesOf(calls, '/rest/api/3/changelog/bulkfetch')).toEqual([
      { issueIdsOrKeys: ['20001'], fieldIds: ['status'], maxResults: 1000 },
    ]);
    const [stored] = await storedTickets(ctx);
    expect(stored).toMatchObject({
      ref: 'ABC-1',
      number: null,
      title: 'Export button',
      state: 'open',
      labels: [
        { name: 'spec', color: null },
        { name: 'factory', color: null },
        { name: 'Ready for agent', color: '#42526E' },
      ],
      url: `${DEMO_JIRA_SITE}/browse/ABC-1`,
      createdAt: new Date(T0),
      updatedAt: new Date(T1),
      closedAt: null,
      assignees: [{ login: 'Ada Lovelace', name: 'Ada Lovelace' }],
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
      milestonesRead: true,
    });
  });

  it('shows a ticket in a mapped status at the stage that status maps to', async () => {
    const root = await jiraProject(ctx);
    await collectJira(
      ctx,
      jiraSite([
        jiraTicket(1, { status: 'Ready for agent', labels: ['spec'] }),
        jiraTicket(2, { status: 'Needs spec', labels: ['spec'] }),
        jiraTicket(3, { status: 'To Do', labels: ['spec'] }),
        jiraTicket(4, { status: 'Done', labels: ['spec'], updated: T1 }),
      ]),
    );
    const outcome = async (ref: string) =>
      (await issueDetail(ctx.db(), root, ref))?.outcome;
    expect((await outcome('ABC-1'))?.stage).toBe('ready');
    expect((await outcome('ABC-2'))?.stage).toBe('needs-spec');
    expect((await outcome('ABC-3'))?.stage).toBe('open');
    expect(
      (await storedTickets(ctx)).map(({ ref, state, closedAt }) => ({
        ref,
        state,
        closedAt,
      })),
    ).toContainEqual({ ref: 'ABC-4', state: 'closed', closedAt: new Date(T1) });
  });

  it('reads only the changes on the next run, then a ticket moved to Ready for agent', async () => {
    const root = await jiraProject(ctx);
    const done = jiraTicket(2, {
      status: 'Done',
      statusCategoryChanged: T0,
    });
    await collectJira(ctx, jiraSite([jiraTicket(1), done]), T1);
    const moved = jiraTicket(1, {
      status: 'Ready for agent',
      updated: T2,
      changelog: [change('100', T2, 'To Do', 'Ready for agent')],
    });
    const { calls } = await collectJira(ctx, jiraSite([moved, done]), T3);
    expect(bodiesOf(calls, SEARCH).map(({ jql }) => jql)).toEqual([
      'project = "ABC" AND updated >= "-8645m" ORDER BY updated ASC, key ASC',
    ]);
    expect(requestsOf(calls)).toEqual(FIRST_READ);
    expect((await issueDetail(ctx.db(), root, 'ABC-1'))?.outcome.stage).toBe(
      'ready',
    );
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual([
      'ABC-1',
      'ABC-2',
    ]);
    expect((await storedProject(ctx))?.syncedFrom).toEqual(new Date(T3));
  });

  it('reads in full again when the flow-state mapping of factory.yml changes', async () => {
    const root = await jiraProject(ctx);
    await collectJira(ctx, jiraSite([jiraTicket(1)]), T1);
    await writeFakeGitHostData(root, {
      ...githubData([], []),
      remoteFactory: jiraFactory({ states: { ...FLOW, ready: 'To Do' } }),
    });
    const { calls } = await collectJira(ctx, jiraSite([jiraTicket(1)]), T2);
    expect(bodiesOf(calls, SEARCH).map(({ jql }) => jql)).toEqual([
      'project = "ABC" ORDER BY updated ASC, key ASC',
    ]);
    expect((await issueDetail(ctx.db(), root, 'ABC-1'))?.outcome.stage).toBe(
      'ready',
    );
  });

  it('filters on the project label and the project key of the project', async () => {
    await jiraProject(
      ctx,
      { team: 'ops' },
      { key: 'OPS', label: 'fac"t\\ory' },
    );
    const { calls } = await collectJira(
      ctx,
      jiraSite([
        jiraTicket(1, { key: 'OPS-1', project: 'OPS', labels: ['fac"t\\ory'] }),
        jiraTicket(2, { key: 'OPS-2', project: 'OPS' }),
      ]),
    );
    expect(bodiesOf(calls, SEARCH).map(({ jql }) => jql)).toEqual([
      'project = "OPS" AND labels = "fac\\"t\\\\ory" ORDER BY updated ASC, key ASC',
    ]);
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual(['OPS-1']);
  });

  it('reads a project without a connection from the git host, with no Jira call', async () => {
    await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(7, T1)], []),
      remoteFactory: jiraFactory(),
    });
    const { calls } = await collectJira(ctx, jiraSite([jiraTicket(1)]));
    expect(calls).toEqual([]);
    expect((await storedTickets(ctx)).map(({ ref }) => ref)).toEqual(['7']);
  });
});
