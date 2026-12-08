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
  collectLinear,
  linearFactory,
  linearProject,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import { issueDetail } from './query.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';
const T4 = '2026-03-09T10:00:00Z';

const REQUESTS = [
  ghRequest(20, [7], [], {
    headRefName: 'feat/eng-12-export',
    body: 'Closes #7',
  }),
  ghRequest(21, [], [], {
    headRefName: 'feat/export-again',
    body: 'Fixes: ENG-12\nCloses OPS-3',
  }),
  ghRequest(22, [], [], { headRefName: 'feat/ENG-1234x' }),
];

async function withRequests(root: string): Promise<void> {
  await writeFakeGitHostData(root, {
    ...githubData([ghIssue(7, T1)], REQUESTS),
    remoteFactory: linearFactory(),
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

describe('the pull requests of a project on Linear', () => {
  it('ties each pull request to the team keys of its branch and closing words', async () => {
    const root = await linearProject(ctx);
    await withRequests(root);
    await collectLinear(ctx, workspace([ticket(12, { title: 'Export' })]));
    expect(await storedCloses()).toEqual({
      20: ['ENG-12'],
      21: ['ENG-12'],
      22: [],
    });
    const detail = await issueDetail(ctx.db(), root, 'ENG-12');
    expect(detail?.requests.map(({ number }) => number)).toEqual([21, 20]);
  });

  it('computes the closes again at the read that follows each tracker change', async () => {
    const root = await linearProject(ctx);
    await withRequests(root);
    await collectLinear(ctx, workspace([ticket(12)]), T1);
    const id = await projectIdOf(root);
    const [connection] = await ctx
      .db()
      .select({ id: trackerConnection.id })
      .from(trackerConnection);
    if (connection === undefined) throw new Error('No connection');
    const projects = projectTrackerStore(ctx.db());
    expect(await projects.save(id, { connection: null })).toBe('saved');
    await collectLinear(ctx, workspace([ticket(12)]), T3);
    expect(await storedCloses()).toEqual({ 20: ['7'], 21: [], 22: [] });
    expect(
      (await issueDetail(ctx.db(), root, '7'))?.requests.map(
        ({ number }) => number,
      ),
    ).toEqual([20]);
    expect(
      await projects.save(id, {
        connection: connection.id,
        team: null,
        project: null,
        label: null,
        token: null,
      }),
    ).toBe('saved');
    await collectLinear(ctx, workspace([ticket(12)]), T4);
    expect(await storedCloses()).toEqual({
      20: ['ENG-12'],
      21: ['ENG-12'],
      22: [],
    });
  });
});
