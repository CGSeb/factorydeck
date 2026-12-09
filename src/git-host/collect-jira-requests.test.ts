import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  gitHostRequest,
  project,
  rootRemote,
  trackerConnection,
} from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { T1, ghIssue, ghRequest } from '../test/git-host.ts';
import {
  collectJira,
  jiraFactory,
  jiraProject,
  jiraSite,
  jiraTicket,
} from '../test/jira-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import { issueDetail } from './query.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';
const T4 = '2026-03-09T10:00:00Z';
const T5 = '2026-03-10T10:00:00Z';

const REQUESTS = [
  ghRequest(20, [7], [], {
    headRefName: 'feat/abc-12-export',
    body: 'Closes #7',
  }),
  ghRequest(21, [], [], {
    headRefName: 'feat/export-again',
    body: 'Fixes: ABC-12\nCloses OPS-3',
  }),
  ghRequest(22, [], [], { headRefName: 'feat/ABC-1234x' }),
  ghRequest(23, [], [], {
    headRefName: 'fix/OPS-3',
    body: 'Closes https://acme.atlassian.net/browse/ABC-12',
  }),
];

const SITE = jiraSite([
  jiraTicket(12, { summary: 'Export' }),
  jiraTicket(3, { id: '30003', key: 'OPS-3', project: 'OPS' }),
]);

async function withRequests(root: string): Promise<void> {
  await writeFakeGitHostData(root, {
    ...githubData([ghIssue(7, T1)], REQUESTS),
    remoteFactory: jiraFactory(),
  });
}

async function storedCloses(): Promise<Record<number, unknown>> {
  const rows = await ctx
    .db()
    .select({ number: gitHostRequest.number, closes: gitHostRequest.closes })
    .from(gitHostRequest)
    .orderBy(asc(gitHostRequest.number));
  return Object.fromEntries(rows.map((row) => [row.number, row.closes]));
}

async function projectIdOf(root: string): Promise<number> {
  const [row] = await ctx
    .db()
    .select({ id: project.id })
    .from(rootRemote)
    .innerJoin(project, eq(project.remote, rootRemote.remote))
    .where(eq(rootRemote.root, root));
  if (row === undefined) throw new Error(`No project for ${root}`);
  return row.id;
}

async function requestsOfTicket(
  root: string,
  ref: string,
): Promise<number[] | undefined> {
  return (await issueDetail(ctx.db(), root, ref))?.requests.map(
    ({ number }) => number,
  );
}

const ON_ABC = { 20: ['ABC-12'], 21: ['ABC-12'], 22: [], 23: [] };

describe('the pull requests of a project on Jira', () => {
  it('ties each pull request to the project keys of its branch and closing words', async () => {
    const root = await jiraProject(ctx);
    await withRequests(root);
    await collectJira(ctx, SITE);
    expect(await storedCloses()).toEqual(ON_ABC);
    expect(await requestsOfTicket(root, 'ABC-12')).toEqual([21, 20]);
  });

  it('matches the key the project stores before the connection default', async () => {
    const root = await jiraProject(ctx, {}, { key: 'OPS' });
    await withRequests(root);
    await collectJira(ctx, SITE);
    expect(await storedCloses()).toEqual({
      20: [],
      21: ['OPS-3'],
      22: [],
      23: ['OPS-3'],
    });
    expect(await requestsOfTicket(root, 'OPS-3')).toEqual([23, 21]);
  });

  it('computes the closes again at the read that follows each tracker change', async () => {
    const root = await jiraProject(ctx);
    await withRequests(root);
    await collectJira(ctx, SITE, T1);
    const id = await projectIdOf(root);
    const [connection] = await ctx
      .db()
      .select({ id: trackerConnection.id })
      .from(trackerConnection);
    if (connection === undefined) throw new Error('No connection');
    const projects = projectTrackerStore(ctx.db());
    expect(await projects.save(id, { connection: null })).toBe('saved');
    await collectJira(ctx, SITE, T3);
    expect(await storedCloses()).toEqual({ 20: ['7'], 21: [], 22: [], 23: [] });
    expect(await requestsOfTicket(root, '7')).toEqual([20]);
    const onJira = {
      connection: connection.id,
      project: null,
      label: null,
      token: null,
    };
    expect(await projects.save(id, { ...onJira, team: null })).toBe('saved');
    await collectJira(ctx, SITE, T4);
    expect(await storedCloses()).toEqual(ON_ABC);
    expect(await projects.save(id, { ...onJira, team: 'OPS' })).toBe('saved');
    await collectJira(ctx, SITE, T5);
    expect(await storedCloses()).toEqual({
      20: [],
      21: ['OPS-3'],
      22: [],
      23: ['OPS-3'],
    });
  });
});
