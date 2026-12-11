import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostIssue, gitHostProject } from '../db/schema.ts';
import {
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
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
import {
  STATUSES,
  collectLinear,
  linearFactory,
  linearProject,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { type Row, githubData, outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();
const { collectNow } = blockerHelpers(ctx);
const T3 = '2026-03-06T10:00:00Z';

function labeled(name: string, createdAt: string, added = true): Row {
  return {
    __typename: added ? 'LabeledEvent' : 'UnlabeledEvent',
    createdAt,
    label: { name },
  };
}

function iso(at: string): string {
  return new Date(at).toISOString();
}

async function histories() {
  const rows = await ctx
    .db()
    .select({
      ref: gitHostIssue.ref,
      working: gitHostIssue.working,
      review: gitHostIssue.review,
      blocked: gitHostIssue.blocked,
    })
    .from(gitHostIssue)
    .orderBy(asc(gitHostIssue.number));
  return Object.fromEntries(rows.map(({ ref, ...history }) => [ref, history]));
}

async function flowHistoryRead(): Promise<boolean | undefined> {
  const [row] = await ctx
    .db()
    .select({ read: gitHostProject.flowHistoryRead })
    .from(gitHostProject);
  return row?.read;
}

describe('the history of the working, review and blocked labels', () => {
  it('stores each addition and removal of each label, matched trimmed and without letter case, then follows them incrementally', async () => {
    const data: FakeGitHostData = githubData(
      [ghIssue(1, T1), ghIssue(2, T1)],
      [],
      {
        labelEvents: {
          '1': [
            labeled('agent:review', T2),
            labeled(' Agent:Working ', T0),
            labeled('agent:working', T1, false),
            labeled('AGENT:BLOCKED', T1),
            labeled('agent:blocked', T2, false),
            labeled('agent:ready', T0),
            labeled('spec', T0),
          ],
        },
      },
    );
    const root = await addProject(ctx.db(), ctx.work(), 'app', data);
    await collectNow();
    expect(await histories()).toEqual({
      1: {
        working: [
          { added: true, at: iso(T0) },
          { added: false, at: iso(T1) },
        ],
        review: [{ added: true, at: iso(T2) }],
        blocked: [
          { added: true, at: iso(T1) },
          { added: false, at: iso(T2) },
        ],
      },
      2: { working: [], review: [], blocked: [] },
    });
    expect(await flowHistoryRead()).toBe(true);

    await writeFakeGitHostData(root, {
      ...data,
      issues: [ghIssue(1, T1), ghIssue(2, T3)],
      labelEvents: {
        ...data.labelEvents,
        '2': [labeled('agent:working', T3), labeled('agent:review', T3)],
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
    expect((await histories())[2]).toEqual({
      working: [{ added: true, at: iso(T3) }],
      review: [{ added: true, at: iso(T3) }],
      blocked: [],
    });
  });

  it('reads a project collected before these histories once again in full', async () => {
    const root = await addProject(
      ctx.db(),
      ctx.work(),
      'app',
      githubData([ghIssue(1, T1)], [], {
        labelEvents: { '1': [labeled('agent:working', T0)] },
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
        readyRead: true,
        reportTextsRead: true,
      });
    await collectNow();
    const [first] = await calls(root);
    expect(first?.args.join(' ')).not.toContain('updated:');
    expect((await histories())[1]).toEqual({
      working: [{ added: true, at: iso(T0) }],
      review: [],
      blocked: [],
    });
    expect(await flowHistoryRead()).toBe(true);
  });

  it('stores Linear status changes as label changes and refills them when the status mapping changes', async () => {
    const root = await linearProject(ctx);
    const tickets = [
      ticket(1, {
        state: 'In Review',
        createdAt: T0,
        updatedAt: T2,
        history: [
          { createdAt: T1, from: 'Todo', to: 'In Progress' },
          { createdAt: T2, from: 'In Progress', to: 'In Review' },
        ],
      }),
    ];
    await collectLinear(ctx, workspace(tickets), T2);
    expect((await histories())['ENG-1']).toEqual({
      working: [
        { added: true, at: iso(T1) },
        { added: false, at: iso(T2) },
      ],
      review: [{ added: true, at: iso(T2) }],
      blocked: [],
    });

    await writeFakeGitHostData(root, {
      ...githubData([], []),
      remoteFactory: linearFactory({
        states: { ...STATUSES, working: 'Todo' },
      }),
    });
    await collectLinear(ctx, workspace(tickets), T3);
    expect((await histories())['ENG-1']?.working).toEqual([
      { added: true, at: iso(T0) },
      { added: false, at: iso(T1) },
    ]);
  });
});
