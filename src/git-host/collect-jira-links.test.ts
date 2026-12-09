import { asc } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { gitHostMilestone } from '../db/schema.ts';
import type { FakeJiraData } from '../demo/fake-jira.ts';
import type { FakeJiraTicketData } from '../demo/fake-jira-tickets.ts';
import { listFeatures } from '../features/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { T1, T2 } from '../test/git-host.ts';
import {
  collectJira,
  jiraProject,
  jiraSite,
  jiraTicket,
  requestsOf,
} from '../test/jira-collect.ts';
import { storedProject, storedTickets } from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';
import { NO_MILESTONE } from './issue-milestones.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';

type Version = NonNullable<
  NonNullable<FakeJiraData['projects']>[number]['versions']
>[number];

const blockedBy = (...keys: string[]) =>
  keys.map((inward) => ({ type: 'Blocks', inward }));

function site(
  tickets: FakeJiraTicketData[],
  versions: Version[] = [],
): FakeJiraData {
  const data = jiraSite(tickets);
  return {
    ...data,
    projects: data.projects.map((project) =>
      project.key === 'ABC' ? { ...project, versions } : project,
    ),
  };
}

async function stored(): Promise<
  Record<string, { blockedBy: string[]; milestone: number | null }>
> {
  return Object.fromEntries(
    (await storedTickets(ctx)).map(({ ref, blockedBy: refs, milestone }) => [
      ref,
      { blockedBy: refs, milestone },
    ]),
  );
}

async function blockers(): Promise<Record<string, string[]>> {
  return Object.fromEntries(
    Object.entries(await stored()).map(([ref, { blockedBy: refs }]) => [
      ref,
      refs,
    ]),
  );
}

async function milestones() {
  return ctx
    .db()
    .select({
      id: gitHostMilestone.id,
      title: gitHostMilestone.title,
      state: gitHostMilestone.state,
      dueOn: gitHostMilestone.dueOn,
    })
    .from(gitHostMilestone)
    .orderBy(asc(gitHostMilestone.id));
}

describe('the blockers of a Jira ticket', () => {
  it('are the inward issues of its Blocks links that the project collects', async () => {
    await jiraProject(ctx, {}, { label: 'factory' });
    const labelled = { labels: ['factory'] };
    await collectJira(
      ctx,
      site([
        jiraTicket(1, {
          ...labelled,
          links: [
            ...blockedBy('ABC-2', 'OPS-1', 'ABC-3', 'ABC-1', 'ABC-2'),
            { type: 'Blocks', outward: 'ABC-4' },
            { type: 'Relates', inward: 'ABC-4' },
            ...blockedBy('ABC-4'),
          ],
        }),
        jiraTicket(2, labelled),
        jiraTicket(3),
        jiraTicket(4, labelled),
        jiraTicket(1, { key: 'OPS-1', id: '30001', project: 'OPS' }),
      ]),
    );
    expect(await blockers()).toEqual({
      'ABC-1': ['ABC-2', 'ABC-4'],
      'ABC-2': [],
      'ABC-4': [],
    });
    expect(await storedProject(ctx)).toMatchObject({ blockersRead: true });
  });

  it('keeps the first 50 blockers left once the others are dropped, in the order Jira gives them', async () => {
    await jiraProject(ctx);
    const others = Array.from({ length: 55 }, (_, index) =>
      jiraTicket(index + 2),
    );
    await collectJira(
      ctx,
      site([
        jiraTicket(1, {
          links: blockedBy(
            ...Array.from(
              { length: 10 },
              (_, index) => `OPS-${String(index + 1)}`,
            ),
            ...others.map(({ key }) => key).reverse(),
          ),
        }),
        ...others,
      ]),
    );
    const kept = (await blockers())['ABC-1'];
    expect(kept).toHaveLength(50);
    expect(kept?.[0]).toBe('ABC-56');
    expect(kept?.at(-1)).toBe('ABC-7');
  });

  it('reads the links of the open stored tickets again, keeps those of an unchanged closed ticket and drops a removed one', async () => {
    await jiraProject(ctx);
    await collectJira(
      ctx,
      site([
        jiraTicket(1, { links: blockedBy('ABC-2') }),
        jiraTicket(2),
        jiraTicket(3, { status: 'Done', links: blockedBy('ABC-2') }),
        jiraTicket(4),
      ]),
      T1,
    );
    expect(await blockers()).toEqual({
      'ABC-1': ['ABC-2'],
      'ABC-2': [],
      'ABC-3': ['ABC-2'],
      'ABC-4': [],
    });
    const { calls } = await collectJira(
      ctx,
      site([
        jiraTicket(1, { links: blockedBy('ABC-4', 'ABC-2', 'ABC-5') }),
        jiraTicket(2, { key: 'OPS-2', formerKeys: ['ABC-2'], project: 'OPS' }),
        jiraTicket(3, { status: 'Done', links: blockedBy('ABC-4') }),
        jiraTicket(4),
        jiraTicket(5, { updated: T3, links: blockedBy('ABC-1') }),
      ]),
      T3,
    );
    expect(requestsOf(calls)).toContain('POST /rest/api/3/issue/bulkfetch');
    expect(await blockers()).toEqual({
      'ABC-1': ['ABC-4', 'ABC-5'],
      'ABC-3': ['ABC-2'],
      'ABC-4': [],
      'ABC-5': ['ABC-1'],
    });
  });
});

describe('the fix versions of a Jira project', () => {
  const VERSIONS: Version[] = [
    { id: '10', name: '1.0', released: true, releaseDate: '2026-02-01' },
    { id: '11', name: '1.1', releaseDate: '2026-04-01' },
    { id: '9', name: '0.9', archived: true },
    { id: '2147483648', name: 'too big' },
    { id: '12', name: '2.0', releaseDate: '2026-04-31' },
  ];

  it('are its milestones, and each ticket takes one of its own fix versions', async () => {
    await jiraProject(ctx);
    const { calls } = await collectJira(
      ctx,
      site(
        [
          jiraTicket(1, { fixVersions: ['10', '11'] }),
          jiraTicket(2, { fixVersions: ['10', '9'] }),
          jiraTicket(3),
          jiraTicket(4, { fixVersions: ['2147483648', '12'] }),
        ],
        VERSIONS,
      ),
    );
    expect(requestsOf(calls).at(-1)).toBe(
      'GET /rest/api/3/project/ABC/version',
    );
    expect(calls.at(-1)?.query).toEqual({
      startAt: '0',
      maxResults: '50',
      orderBy: 'sequence',
    });
    expect(await milestones()).toEqual([
      { id: 9, title: '0.9', state: 'closed', dueOn: null },
      { id: 10, title: '1.0', state: 'closed', dueOn: '2026-02-01' },
      { id: 11, title: '1.1', state: 'open', dueOn: '2026-04-01' },
      { id: 12, title: '2.0', state: 'open', dueOn: null },
    ]);
    expect(await stored()).toMatchObject({
      'ABC-1': { milestone: 11 },
      'ABC-2': { milestone: 10 },
      'ABC-3': { milestone: null },
      'ABC-4': { milestone: 12 },
    });
    expect(await storedProject(ctx)).toMatchObject({ milestonesRead: true });
  });

  it('reads every page of versions and replaces the stored set at each run', async () => {
    await jiraProject(ctx);
    const many: Version[] = Array.from({ length: 120 }, (_, index) => ({
      id: String(index + 1),
      name: `v${String(index + 1)}`,
    }));
    const { calls } = await collectJira(ctx, site([], many), T1);
    expect(
      calls
        .filter(({ path }) => path.endsWith('/version'))
        .map(({ query }) => query?.['startAt']),
    ).toEqual(['0', '50', '100']);
    expect(await milestones()).toHaveLength(120);
    await collectJira(ctx, site([], [{ id: '7', name: 'only' }]), T3);
    expect((await milestones()).map(({ title }) => title)).toEqual(['only']);
  });

  it('filters the features list by the title of a fix version', async () => {
    await jiraProject(ctx);
    await collectJira(
      ctx,
      site(
        [
          jiraTicket(1, { fixVersions: ['11'] }),
          jiraTicket(2, { fixVersions: ['10'] }),
          jiraTicket(3),
        ],
        VERSIONS,
      ),
    );
    const rows = async (milestone: string) =>
      (
        await listFeatures(
          ctx.db(),
          { period: 'all', timeZone: 'UTC', milestone, now: new Date(T3) },
          DEFAULT_CONFIG,
        )
      ).rows;
    const listed = async (milestone: string) =>
      (await rows(milestone)).map(({ reference }) => reference);
    expect(await listed('1.1')).toEqual(['ABC-1']);
    expect(await listed('1.0')).toEqual(['ABC-2']);
    expect(await listed(NO_MILESTONE)).toEqual(['ABC-3']);
    expect((await rows('1.1'))[0]?.milestone).toMatchObject({
      title: '1.1',
      state: 'open',
    });
  });

  it('moves an unchanged open ticket to the next unreleased version once one is released, and keeps the milestone of an unchanged closed one', async () => {
    await jiraProject(ctx);
    const unreleased: Version[] = [
      { id: '10', name: '1.0', releaseDate: '2026-03-03' },
      { id: '11', name: '1.1', releaseDate: '2026-04-01' },
    ];
    await collectJira(
      ctx,
      site(
        [
          jiraTicket(1, { fixVersions: ['10', '11'] }),
          jiraTicket(2, { status: 'Done', fixVersions: ['10'] }),
        ],
        unreleased,
      ),
      T2,
    );
    expect(await stored()).toMatchObject({
      'ABC-1': { milestone: 10 },
      'ABC-2': { milestone: 10 },
    });
    await collectJira(
      ctx,
      site(
        [
          jiraTicket(1, { fixVersions: ['10', '11'] }),
          jiraTicket(2, { status: 'Done', fixVersions: ['11'] }),
        ],
        [{ ...unreleased[0]!, released: true }, unreleased[1]!],
      ),
      T3,
    );
    expect(await stored()).toMatchObject({
      'ABC-1': { milestone: 11 },
      'ABC-2': { milestone: 10 },
    });
    expect((await milestones()).map(({ state }) => state)).toEqual([
      'closed',
      'open',
    ]);
  });
});
