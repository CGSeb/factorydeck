import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostProject, gitHostRequest } from '../db/schema.ts';
import {
  FACTORY_WORKFLOW,
  type FakeGitHostData,
  writeFakeGitHostData,
} from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import { featureDetail, versionDetailOf } from '../features/query.ts';
import { INVALID_VERSION } from '../features/types.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { allTime, state } from '../test/features.ts';
import { T0, T1, T2, calls, ghIssue, remoteOfRoot } from '../test/git-host.ts';
import {
  type Row,
  closed,
  comment,
  githubData,
  merged,
  open,
  outcomeContext,
  serenity,
} from '../test/outcome.ts';
import { collect } from './collect.ts';
import { issueDetail } from './query.ts';
import type { IssueMilestone } from './types.ts';

const ctx = outcomeContext();
const PULL_20 = 'https://github.com/example-org/example-app/pull/20';
const MR_3 = 'https://gitlab.com/example-group/example-api/-/merge_requests/3';
const T3 = '2026-03-06T10:00:00Z';
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;

function at(value: string): string {
  return new Date(value).toISOString();
}

function linked(body: string, createdAt: string, url: unknown): Row {
  return { ...comment(body, createdAt), url };
}

async function storedTexts(): Promise<unknown[]> {
  const rows = await ctx
    .db()
    .select({ reportTexts: gitHostRequest.reportTexts })
    .from(gitHostRequest);
  return rows.map((row) => row.reportTexts);
}

async function milestonesOf(
  root: string,
  reference: string,
): Promise<IssueMilestone[] | undefined> {
  const detail = await featureDetail(
    ctx.db(),
    { project: root, reference },
    allTime,
    { config: DEFAULT_CONFIG, state },
  );
  return detail?.detail?.milestones;
}

async function collectAt(now: string): Promise<void> {
  const result = await collect(ctx.db(), {
    ...fakeCollectionInProcess(),
    now: () => new Date(now),
  });
  expect(result.failures).toEqual([]);
}

describe('the text and link of serenity reports', () => {
  it('keeps them for GitHub report comments only, and gives them on report milestones of features and bugs', async () => {
    const report = `${serenity(70)}\nThe token ${TOKEN} was in a log.\0`;
    const root = await ctx.collected(
      githubData(
        [closed(1), closed(2, 'bug')],
        [
          merged(
            20,
            [1],
            [
              linked('Thanks, merging.', T0, `${PULL_20}#issuecomment-1`),
              linked(report, T1, `${PULL_20}#issuecomment-2`),
              linked(serenity(90), T2, 'javascript:alert(1)'),
            ],
          ),
          merged(21, [2], [linked(serenity(85), T1, `${PULL_20}#c3`)]),
        ],
        { factory: `${FACTORY_WORKFLOW}bugs:\n  label: bug\n` },
      ),
    );
    const masked = (await storedTexts()).flat();
    expect(JSON.stringify(masked)).not.toContain('Thanks, merging.');
    expect(JSON.stringify(masked)).not.toContain(TOKEN);

    const milestones = await milestonesOf(root, '1');
    expect(milestones).toHaveLength(2);
    expect(milestones?.[0]).toMatchObject({
      kind: 'report',
      at: at(T1),
      score: 70,
      commentUrl: `${PULL_20}#issuecomment-2`,
    });
    const first = milestones?.[0];
    const body = first?.kind === 'report' ? first.body : undefined;
    expect(body).toContain('## Serenity: 70/100 (threshold 80)');
    expect(body).not.toContain(TOKEN);
    expect(body).not.toContain('\0');
    expect(milestones?.[1]).toMatchObject({
      score: 90,
      body: serenity(90),
      commentUrl: null,
    });

    const bug = await versionDetailOf(
      ctx.db(),
      { project: root, reference: '2' },
      { ...allTime, version: 1 },
      { config: DEFAULT_CONFIG, state },
    );
    if (bug === INVALID_VERSION) throw new Error('No version 1');
    expect(bug?.kind).toBe('bug');
    expect(bug?.version).toMatchObject({ number: 1 });
    expect(bug?.detail?.milestones).toEqual([
      expect.objectContaining({
        body: serenity(85),
        commentUrl: `${PULL_20}#c3`,
      }),
    ]);
  });

  it('keeps them for GitLab notes, with the merge request URL and #note_<id>, ignoring system notes', async () => {
    const request: Row = {
      iid: 3,
      project_id: 7,
      target_project_id: 7,
      title: 'Request 3',
      state: 'merged',
      draft: false,
      source_branch: 'feat/21',
      web_url: MR_3,
      created_at: T0,
      merged_at: T1,
      closed_at: T1,
      updated_at: T1,
      head_pipeline: { status: 'success' },
    };
    const data: FakeGitHostData = {
      host: 'gitlab',
      repository: 'example-group/example-api',
      labels: [],
      issues: [
        {
          iid: 21,
          project_id: 7,
          title: 'Issue 21',
          state: 'closed',
          labels: [],
          web_url: 'https://gitlab.com/example-group/example-api/-/issues/21',
          created_at: T0,
          closed_at: T1,
          updated_at: T1,
        },
      ],
      requests: [request],
      closes: { '3': [{ iid: 21, project_id: 7 }] },
      notes: {
        '3': [
          { id: 40, body: serenity(99), system: true, created_at: T0 },
          { id: 41, body: serenity(64), system: false, created_at: T1 },
          { body: serenity(66), system: false, created_at: T2 },
        ],
      },
    };
    const root = await ctx.collected(data);
    expect(await storedTexts()).toEqual([
      [
        { at: at(T1), body: serenity(64), commentUrl: `${MR_3}#note_41` },
        { at: at(T2), body: serenity(66), commentUrl: null },
      ],
    ]);
    expect(
      (await milestonesOf(root, '21'))?.map((milestone) =>
        milestone.kind === 'report'
          ? [milestone.score, milestone.commentUrl]
          : null,
      ),
    ).toEqual([
      [64, `${MR_3}#note_41`],
      [66, null],
    ]);
  });

  it('gives null for a report stored without them, and no text outside the issue detail route', async () => {
    const root = await ctx.collected(
      githubData(
        [closed(1)],
        [merged(20, [1], [linked(serenity(85), T1, `${PULL_20}#c1`)])],
      ),
    );
    const withoutTexts = await issueDetail(ctx.db(), root, '1');
    expect(withoutTexts?.milestones[0]).not.toHaveProperty('body');
    expect(withoutTexts?.milestones[0]).not.toHaveProperty('commentUrl');

    await ctx.db().update(gitHostRequest).set({ reportTexts: [] });
    expect(await milestonesOf(root, '1')).toEqual([
      expect.objectContaining({ score: 85, body: null, commentUrl: null }),
    ]);
  });

  it('gives no text to a needs-spec milestone', async () => {
    const root = await ctx.collected(
      githubData([ghIssue(1, T1)], [open(20, [1], [comment(serenity(85))])], {
        labelEvents: {
          '1': [
            {
              __typename: 'LabeledEvent',
              createdAt: T0,
              label: { name: 'agent:needs-spec' },
            },
          ],
        },
      }),
    );
    const milestones = await milestonesOf(root, '1');
    expect(milestones?.map((milestone) => milestone.kind)).toEqual([
      'needs-spec',
      'report',
    ]);
    expect(milestones?.[0]).toEqual({
      kind: 'needs-spec',
      at: at(T0),
      removedAt: null,
    });
  });

  it('follows a comment edited or deleted at the request next update', async () => {
    const data = githubData(
      [ghIssue(1, T1)],
      [open(20, [1], [linked(serenity(70), T1, `${PULL_20}#c1`)])],
    );
    const root = await ctx.collected(data);
    await writeFakeGitHostData(root, {
      ...data,
      requests: [
        open(20, [1], [linked(serenity(75), T1, `${PULL_20}#c1`)], T3),
      ],
    });
    await collectAt(T3);
    expect(await milestonesOf(root, '1')).toEqual([
      expect.objectContaining({ score: 75, body: serenity(75) }),
    ]);

    const later = '2026-03-07T10:00:00Z';
    await writeFakeGitHostData(root, {
      ...data,
      requests: [open(20, [1], [], later)],
    });
    await collectAt(later);
    expect(await milestonesOf(root, '1')).toEqual([]);
    expect(await storedTexts()).toEqual([[]]);
  });

  it('reads a project collected before report texts once again in full', async () => {
    const data = githubData(
      [closed(1)],
      [merged(20, [1], [linked(serenity(85), T1, `${PULL_20}#c1`)])],
    );
    const root = await ctx.collected(data);
    const remote = await remoteOfRoot(ctx.db(), root);
    await ctx.db().update(gitHostRequest).set({ reportTexts: [] });
    await ctx
      .db()
      .update(gitHostProject)
      .set({ reportTextsRead: false })
      .where(eq(gitHostProject.remote, remote));
    const before = (await calls(root)).length;

    await collectAt(T3);
    const requestCall = (await calls(root))
      .slice(before)
      .find((call) => call.args[0] === 'pr');
    expect(requestCall?.args.join(' ')).not.toContain('updated:');
    expect(await storedTexts()).toEqual([
      [{ at: at(T1), body: serenity(85), commentUrl: `${PULL_20}#c1` }],
    ]);

    const again = (await calls(root)).length;
    await collectAt('2026-03-07T10:00:00Z');
    expect(
      (await calls(root))
        .slice(again)
        .find((call) => call.args[0] === 'pr')
        ?.args.join(' '),
    ).toContain('updated:');
  });
});
