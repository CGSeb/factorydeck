import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../db/client.ts';
import { gitHostProject, project } from '../db/schema.ts';
import { answerSource } from '../features/answers.ts';
import { listFeatures } from '../features/query.ts';
import { collect } from '../git-host/collect.ts';
import { issueDetail } from '../git-host/query.ts';
import { DEFAULT_CONFIG } from '../roles/config.ts';
import { createTestDatabase } from '../test/postgres.ts';
import { sessionsFolder } from '../test/session-logs.ts';
import { secretKey } from '../team/token-cipher.ts';
import { FAKE_SECRET_KEY } from './fake-git-host-token.ts';
import { fakeJira } from './fake-jira.ts';
import {
  DEMO_JIRA_ARCHIVED,
  DEMO_JIRA_RELEASED,
  DEMO_JIRA_UNCLOSABLE,
  DEMO_JIRA_UNRELEASED,
  EXAMPLE_JIRA,
  demoJira,
} from './jira-demo.ts';
import { DEMO_JIRA_AGENT, DEMO_JIRA_QUESTIONS } from './jira-demo-questions.ts';
import { demoCollection } from './linear-demo.ts';
import { addDemoProjects, recordDemoRemotes } from './projects.ts';
import { writeDemoSessions } from './sessions.ts';

const NOW = new Date('2026-03-12T15:30:00Z');

let db: Database;
let close: () => Promise<void>;
let collected: Awaited<ReturnType<typeof collect>>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase({ linkRoots: false }));
  const projects = await sessionsFolder();
  await writeDemoSessions(await sessionsFolder(), NOW, projects);
  await recordDemoRemotes(db, projects);
  await addDemoProjects(db, NOW, projects);
  collected = await collect(db, demoCollection(NOW));
});

afterAll(async () => {
  await close();
});

describe('the demo project on a Jira connection', () => {
  const query = {
    period: 'all',
    timeZone: 'UTC',
    project: EXAMPLE_JIRA,
    now: NOW,
  } as const;

  it('is collected with the other demo projects', () => {
    expect(collected).toMatchObject({ projects: 4, failures: [] });
  });

  it('has tickets in each flow status and in unmapped ones, a bug and blocked tickets', async () => {
    const list = await listFeatures(db, query, DEFAULT_CONFIG);
    const row = (reference: string) =>
      list.rows.find((found) => found.reference === reference);
    expect(
      new Set(list.rows.map((found) => found.outcome?.stage ?? null)),
    ).toEqual(
      new Set([
        'ready',
        'working',
        'in-review',
        'merged',
        'needs-spec',
        'blocked',
        'open',
        'closed',
      ]),
    );
    expect(row('ABC-7')?.kind).toBe('bug');
    expect(row('ABC-9')?.blockedBy).toMatchObject([
      { reference: 'ABC-2', state: 'open' },
    ]);
    expect(row('ABC-10')?.blockedBy).toMatchObject([
      { reference: 'ABC-8', state: 'closed' },
    ]);
    expect(row('ABC-11')?.blockedBy).toEqual([]);
    expect(row('ABC-2')?.blockedBy).toEqual([]);
  });

  it('has a released, an unreleased and an archived fix version, and a ticket with two', async () => {
    const list = await listFeatures(db, query, DEFAULT_CONFIG);
    expect(
      list.milestones
        .map(({ title }) => title)
        .filter((title) => title !== null),
    ).toEqual(
      expect.arrayContaining([
        DEMO_JIRA_ARCHIVED,
        DEMO_JIRA_RELEASED,
        DEMO_JIRA_UNRELEASED,
      ]),
    );
    const unreleased = await listFeatures(
      db,
      { ...query, milestone: DEMO_JIRA_UNRELEASED },
      DEFAULT_CONFIG,
    );
    expect(unreleased.rows.map(({ reference }) => reference).sort()).toEqual([
      'ABC-1',
      'ABC-12',
      'ABC-2',
      'ABC-9',
    ]);
    expect(
      unreleased.rows.find(({ reference }) => reference === 'ABC-12')
        ?.milestone,
    ).toMatchObject({ title: DEMO_JIRA_UNRELEASED, state: 'open' });
  });

  it('lists the merged ticket whose workflow offers no transition to a done status', async () => {
    expect(collected.ticketCloseFailures).toEqual([]);
    const [row] = await db
      .select({ unclosed: gitHostProject.trackerUnclosed })
      .from(project)
      .innerJoin(gitHostProject, eq(gitHostProject.remote, project.remote))
      .where(eq(project.slug, EXAMPLE_JIRA));
    expect(row?.unclosed).toEqual([DEMO_JIRA_UNCLOSABLE]);
  });

  it('ties a pull request to the ticket its branch names', async () => {
    const detail = await issueDetail(db, EXAMPLE_JIRA, 'ABC-12');
    expect(detail?.requests).toMatchObject([
      { number: 1, title: 'Search filters', state: 'open' },
    ]);
  });

  it('has a ticket in Needs spec whose questions come from an ADF comment with a list and a link', async () => {
    const answers = answerSource(db, {
      secretKey: secretKey(FAKE_SECRET_KEY),
      jira: fakeJira(demoJira(NOW), () => NOW),
    });
    expect(
      await answers.questions({ project: EXAMPLE_JIRA, reference: 'ABC-4' }),
    ).toMatchObject({
      status: 'ok',
      tracker: 'jira',
      questions: {
        url: 'https://example.atlassian.net/browse/ABC-4?focusedCommentId=200041',
        author: DEMO_JIRA_AGENT,
        body: DEMO_JIRA_QUESTIONS,
      },
    });
  });
});
