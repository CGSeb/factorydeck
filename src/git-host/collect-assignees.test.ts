import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import {
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import {
  T0,
  T1,
  T2,
  addProject,
  calls,
  ghIssue,
  remoteOfRoot,
} from '../test/git-host.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import { collect } from './collect.ts';
import { lookupAssignees } from './issue-assignees.ts';

const ctx = outcomeContext();

function assigned(number: number, assignees: unknown, updatedAt = T1) {
  return ghIssue(number, updatedAt, { assignees });
}

function ghUser(login: string, name: unknown = '') {
  return { id: `U_${login}`, login, name };
}

async function collectNow(at = T2): Promise<void> {
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    now: () => new Date(at),
  });
  expect(result.failures).toEqual([]);
}

async function storedAssignees(): Promise<Record<number, unknown>> {
  const rows = await ctx
    .db()
    .select({
      ref: gitHostIssue.ref,
      assignees: gitHostIssue.assignees,
    })
    .from(gitHostIssue);
  return Object.fromEntries(rows.map((row) => [row.ref, row.assignees]));
}

describe('collecting the assignees of GitHub issues', () => {
  it('stores each assignee login as given and trimmed name, sorted by login lower-cased, from the issue list only', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData(
        [
          assigned(1, [
            ghUser('zoe', '  Zoé Martin '),
            ghUser('Bob', null),
            ghUser('alice', '   '),
            { login: 'carol' },
          ]),
          assigned(2, []),
          ghIssue(3, T1),
        ],
        [],
      ),
    );
    await collectNow();
    expect(await storedAssignees()).toEqual({
      1: [
        { login: 'alice', name: '' },
        { login: 'Bob', name: '' },
        { login: 'carol', name: '' },
        { login: 'zoe', name: 'Zoé Martin' },
      ],
      2: [],
      3: [],
    });
    const lookup = await lookupAssignees(ctx.db(), [
      { project: root, reference: '1' },
      { project: root, reference: '2' },
      { project: root, reference: '9' },
    ]);
    expect(
      lookup({ project: root, reference: '1' }).map((a) => a.login),
    ).toEqual(['alice', 'Bob', 'carol', 'zoe']);
    expect(lookup({ project: root, reference: '2' })).toEqual([]);
    expect(lookup({ project: root, reference: '9' })).toEqual([]);
    const issueList = (await calls(root)).filter(
      (call) => call.args[0] === 'issue',
    );
    expect(issueList).toHaveLength(1);
    expect(issueList[0]?.args.join(' ')).toContain(
      'updatedAt,milestone,assignees',
    );
    expect(
      (await calls(root)).filter((call) =>
        call.args.join(' ').includes('assignees/'),
      ),
    ).toEqual([]);
  });

  it('skips an entry without a login or of the wrong type, and keeps the issue', async () => {
    await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData(
        [
          assigned(1, [
            null,
            'dave',
            42,
            ['erin'],
            { name: 'No Login' },
            { login: '', name: 'Empty' },
            { login: 7, name: 'Number' },
            ghUser('frank', 12),
          ]),
          assigned(2, { login: 'grace' }),
        ],
        [],
      ),
    );
    await collectNow();
    expect(await storedAssignees()).toEqual({
      1: [{ login: 'frank', name: '' }],
      2: [],
    });
  });

  it('keeps the first 20 assignees in login order', async () => {
    const logins = Array.from(
      { length: 23 },
      (_, index) => `user${String(index).padStart(2, '0')}`,
    ).reverse();
    await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData(
        [
          assigned(
            1,
            logins.map((login) => ghUser(login)),
          ),
        ],
        [],
      ),
    );
    await collectNow();
    const stored = (await storedAssignees())[1] as { login: string }[];
    expect(stored.map((a) => a.login)).toEqual(
      Array.from(
        { length: 20 },
        (_, index) => `user${String(index).padStart(2, '0')}`,
      ),
    );
  });

  it('shows an assignee added or removed on the git host at the next run', async () => {
    const data: FakeGitHostData = githubData(
      [
        assigned(1, [ghUser('alice', 'Alice'), ghUser('bob', 'Bob')]),
        assigned(2, []),
      ],
      [],
    );
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    await writeFakeGitHostData(root, {
      ...data,
      issues: [
        assigned(1, [ghUser('bob', 'Bob')], T2),
        assigned(2, [ghUser('carol', 'Carol')], T2),
      ],
      log: join(root, 'calls.log'),
    });
    await collectNow('2026-03-06T10:00:00Z');
    expect(
      (await calls(root))
        .filter((call) => call.args[0] === 'issue')
        .at(-1)
        ?.args.join(' '),
    ).toContain('updated:');
    expect(await storedAssignees()).toEqual({
      1: [{ login: 'bob', name: 'Bob' }],
      2: [{ login: 'carol', name: 'Carol' }],
    });
  });

  it('reads a project collected before the assignees once again in full', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([assigned(1, [ghUser('alice', 'Alice')])], []),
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
      });
    await ctx
      .db()
      .insert(gitHostIssue)
      .values({
        remote,
        ref: '1',
        number: 1,
        title: 'Issue 1',
        state: 'open',
        labels: [],
        url: 'https://github.com/example-org/example-app/issues/1',
        createdAt: new Date(T0),
        updatedAt: new Date(T0),
      });
    expect(await storedAssignees()).toEqual({ 1: [] });
    await collectNow();
    const [first] = await calls(root);
    expect(first?.args.join(' ')).not.toContain('updated:');
    const [state] = await ctx
      .db()
      .select({ read: gitHostProject.assigneesRead })
      .from(gitHostProject);
    expect(state?.read).toBe(true);
    expect(await storedAssignees()).toEqual({
      1: [{ login: 'alice', name: 'Alice' }],
    });
  });
});

describe('collecting the assignees of GitLab issues', () => {
  it('stores each username and name from the issue list', async () => {
    await addProject(ctx.db(), ctx.work(), 'api', {
      host: 'gitlab',
      repository: 'example-group/example-api',
      issues: [
        {
          iid: 7,
          title: 'Add refunds',
          state: 'opened',
          labels: [],
          web_url: 'https://gitlab.com/example-group/example-api/-/issues/7',
          created_at: T0,
          closed_at: null,
          updated_at: T1,
          assignee: { id: 1, username: 'ignored', name: 'Ignored' },
          assignees: [
            { id: 2, username: 'yann', name: ' Yann ', avatar_url: 'x' },
            { id: 3, name: 'No Username' },
            { id: 4, username: 'Ada', name: null },
          ],
        },
        {
          iid: 8,
          title: 'Fix totals',
          state: 'opened',
          labels: [],
          web_url: 'https://gitlab.com/example-group/example-api/-/issues/8',
          created_at: T0,
          closed_at: null,
          updated_at: T1,
          assignees: [],
        },
      ],
      requests: [],
    });
    await collectNow();
    expect(await storedAssignees()).toEqual({
      7: [
        { login: 'Ada', name: '' },
        { login: 'yann', name: 'Yann' },
      ],
      8: [],
    });
  });
});
