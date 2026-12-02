import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import {
  FACTORY_WORKFLOW,
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { blockerHelpers } from '../test/blockers.ts';
import {
  T0,
  T1,
  T2,
  addProject,
  calls,
  ghIssue,
  remoteOfRoot,
} from '../test/git-host.ts';
import { type Row, githubData, outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';

const ctx = outcomeContext();
const { collectNow } = blockerHelpers(ctx);
const T3 = '2026-03-06T10:00:00Z';

function workflow(
  { mergeMethod, workers }: { mergeMethod?: string; workers?: string },
  gitHost = 'github',
): string {
  return [
    'version: 2',
    'repository:',
    `  git_host: ${gitHost}`,
    ...(mergeMethod === undefined ? [] : [`  merge_method: ${mergeMethod}`]),
    FACTORY_WORKFLOW.trimEnd(),
    ...(workers === undefined ? [] : [`  parallel_workers: ${workers}`]),
    '',
  ].join('\n');
}

function labeled(name: string, createdAt: string, added = true): Row {
  return {
    __typename: added ? 'LabeledEvent' : 'UnlabeledEvent',
    createdAt,
    label: { name },
  };
}

async function settings() {
  const [row] = await ctx
    .db()
    .select({
      parallelWorkers: gitHostProject.parallelWorkers,
      mergeMethod: gitHostProject.mergeMethod,
      readyRead: gitHostProject.readyRead,
    })
    .from(gitHostProject);
  return row;
}

async function readyHistory() {
  const rows = await ctx
    .db()
    .select({ number: gitHostIssue.number, ready: gitHostIssue.ready })
    .from(gitHostIssue)
    .orderBy(asc(gitHostIssue.number));
  return Object.fromEntries(rows.map((row) => [row.number, row.ready]));
}

describe('build.parallel_workers and repository.merge_method', () => {
  it('stores them, follows a change at the next run and keeps them when a read fails', async () => {
    const data = {
      ...githubData([ghIssue(1, T1)], []),
      remoteFactory: workflow({ mergeMethod: 'rebase', workers: '4' }),
    };
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    expect(await settings()).toEqual({
      parallelWorkers: 4,
      mergeMethod: 'rebase',
      readyRead: true,
    });

    await writeFakeGitHostData(root, {
      ...data,
      remoteFactory: workflow({ mergeMethod: 'fast-forward', workers: '"3"' }),
    });
    await collectNow();
    expect(await settings()).toMatchObject({
      parallelWorkers: null,
      mergeMethod: null,
    });

    await writeFakeGitHostData(root, {
      ...data,
      remoteFactory: workflow({ mergeMethod: 'squash', workers: '32' }),
    });
    await collectNow();
    expect(await settings()).toMatchObject({
      parallelWorkers: 32,
      mergeMethod: 'squash',
    });

    await writeFakeGitHostData(root, {
      ...data,
      remoteFactory: workflow({ mergeMethod: 'merge', workers: '2' }, 'GitLab'),
    });
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      now: () => new Date(T2),
    });
    expect(result.failures).toHaveLength(1);
    expect(await settings()).toMatchObject({
      parallelWorkers: 32,
      mergeMethod: 'squash',
    });
  });

  it('stores nothing for missing keys, without a collection error', async () => {
    await addProject(ctx.db(), ctx.work(), 'app', {
      ...githubData([ghIssue(1, T1)], []),
      remoteFactory: workflow({}),
    });
    await collectNow();
    expect(await settings()).toEqual({
      parallelWorkers: null,
      mergeMethod: null,
      readyRead: true,
    });
  });
});

describe('the history of the ready label', () => {
  it('stores each addition and removal of the ready label only, then follows it incrementally', async () => {
    const data: FakeGitHostData = githubData(
      [ghIssue(1, T1), ghIssue(2, T1)],
      [],
      {
        labelEvents: {
          '1': [
            labeled('agent:ready', T1, false),
            labeled('Agent:Ready', T0),
            labeled('agent:working', T1),
            labeled('agent:needs-spec', T1),
          ],
        },
      },
    );
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    expect(await readyHistory()).toEqual({
      1: [
        { added: true, at: new Date(T0).toISOString() },
        { added: false, at: new Date(T1).toISOString() },
      ],
      2: [],
    });

    await writeFakeGitHostData(root, {
      ...data,
      issues: [ghIssue(1, T1), ghIssue(2, T3)],
      labelEvents: {
        ...data.labelEvents,
        '2': [labeled('agent:ready', T3)],
      },
      log: join(root, 'calls.log'),
    });
    await collectNow(T3);
    expect(
      (await calls(root))
        .filter((call) => call.args[0] === 'issue')
        .at(-1)
        ?.args.join(' '),
    ).toContain('updated:');
    expect((await readyHistory())[2]).toEqual([
      { added: true, at: new Date(T3).toISOString() },
    ]);
  });

  it('reads a project collected before the ready label once again in full', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([ghIssue(1, T1)], [], {
        labelEvents: { '1': [labeled('agent:ready', T0)] },
      }),
    );
    const remote = await remoteOfRoot(ctx.db(), root);
    await ctx
      .db()
      .insert(gitHostProject)
      .values({
        remote,
        gitHost: 'github',
        repository: remote.toLowerCase(),
        syncedFrom: new Date(T2),
        stageLabels: {
          ready: 'agent:ready',
          working: 'agent:working',
          needs_spec: 'agent:needs-spec',
          review: 'agent:review',
          blocked: 'agent:blocked',
        },
        autoMerge: true,
        historyRead: true,
        fixRead: true,
        stateEventsRead: true,
        bodyClosesRead: true,
        milestonesRead: true,
        assigneesRead: true,
        blockersRead: true,
      });
    await collectNow();
    const [first] = await calls(root);
    expect(first?.args.join(' ')).not.toContain('updated:');
    expect(await readyHistory()).toEqual({
      1: [{ added: true, at: new Date(T0).toISOString() }],
    });
    expect((await settings())?.readyRead).toBe(true);
  });
});
