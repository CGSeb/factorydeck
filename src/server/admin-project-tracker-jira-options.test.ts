import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import { type FakeJiraData, fakeJira } from '../demo/fake-jira.ts';
import { START } from '../test/auth-app.ts';
import {
  JIRA_DATA,
  LABELS,
  SEARCH,
  STATUSES,
  options,
  pathsOf,
  setUpJira,
} from '../test/project-tracker-jira.ts';
import { storedProject } from '../test/project-tracker.ts';
import { h, useHarness } from '../test/team-status.ts';
import { useFakeJira } from '../test/trackers.ts';

useHarness();

const ABC_STATES = [
  { name: 'Blocked', type: 'indeterminate' },
  { name: 'Done', type: 'done' },
  { name: 'In Progress', type: 'indeterminate' },
  { name: 'In Review', type: 'indeterminate' },
  { name: 'Needs spec', type: 'new' },
  { name: 'Ready', type: 'new' },
];

function projects(count: number): FakeJiraData['projects'] {
  return Array.from({ length: count }, (_, index) => ({
    id: String(index),
    key: index === 0 ? 'ABC' : `P${String(index).padStart(4, '0')}`,
    name: `Project ${String(index).padStart(4, '0')}`,
    issueTypes: [],
  }));
}

describe('GET tracker options with a Jira connection', () => {
  it("answers the Jira projects, the site's labels and the default project's statuses, and stores nothing", async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    const before = await storedProject(id);
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toEqual({
      status: 200,
      body: {
        teams: [
          { key: 'ABC', name: 'Alpha' },
          { key: 'OPS', name: 'Operations' },
        ],
        projects: [],
        labels: [{ name: 'backend' }, { name: 'factory' }],
        states: ABC_STATES,
      },
    });
    expect(pathsOf(calls)).toEqual([
      `${SEARCH}?startAt=0&maxResults=100&orderBy=key`,
      `${LABELS}?startAt=0&maxResults=1000`,
      STATUSES,
    ]);
    expect(calls[0]).toMatchObject({
      site: 'https://example.atlassian.net',
      email: 'demo@example.com',
      token: 'jira_api_demo_factorydeck',
    });
    expect(await storedProject(id)).toEqual(before);
  });

  it('answers the statuses of the given project, trimmed and upper-cased', async () => {
    const { cookie, id, connection, calls } = await setUpJira();
    expect(
      await options(
        cookie,
        id,
        `?connection=${String(connection)}&team=%20ops%20`,
      ),
    ).toMatchObject({
      status: 200,
      body: {
        states: [
          { name: 'Closed', type: 'done' },
          { name: 'In Progress', type: 'indeterminate' },
          { name: 'In Review', type: 'indeterminate' },
          { name: 'Ready', type: 'new' },
        ],
      },
    });
    expect(pathsOf(calls).at(-1)).toBe('/rest/api/3/project/OPS/statuses');
  });

  it('sorts by name case-insensitively, by key for the same name, and leaves out keys with an underscore', async () => {
    const issueTypes: FakeJiraData['projects'][number]['issueTypes'] = [];
    const { cookie, id, connection } = await setUpJira(
      {},
      {
        ...JIRA_DATA,
        projects: [
          ...JIRA_DATA.projects.slice(0, 1),
          { id: '1', key: 'ZED', name: 'beta', issueTypes },
          { id: '2', key: 'AB_C', name: 'Gamma', issueTypes },
          { id: '3', key: 'BBB', name: 'Beta', issueTypes },
          { id: '4', key: 'AAA', name: 'Beta', issueTypes },
        ],
        labels: ['b', 'A', 'c'],
      },
    );
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toMatchObject({
      status: 200,
      body: {
        teams: [
          { key: 'ABC', name: 'Alpha' },
          { key: 'AAA', name: 'Beta' },
          { key: 'BBB', name: 'Beta' },
          { key: 'ZED', name: 'beta' },
        ],
        labels: [{ name: 'A' }, { name: 'b' }, { name: 'c' }],
      },
    });
  });

  it('follows the pages by the number of items received, and cuts each list at 1,000', async () => {
    const data: FakeJiraData = {
      ...JIRA_DATA,
      projects: [...JIRA_DATA.projects.slice(0, 1), ...projects(150).slice(1)],
      labels: ['c', 'a', 'e', 'b', 'd'],
    };
    const { cookie, id, connection, calls } = await setUpJira({}, data);
    const fake = fakeJira(data);
    h.jira = (request) => {
      calls.push(request);
      return fake(
        request.path === LABELS
          ? { ...request, query: { ...request.query, maxResults: '2' } }
          : request,
      );
    };
    const answer = await options(
      cookie,
      id,
      `?connection=${String(connection)}`,
    );
    expect(answer).toMatchObject({ status: 200 });
    const body = answer.body as { teams: unknown[]; labels: unknown[] };
    expect(body.teams).toHaveLength(150);
    expect(body.labels).toEqual(
      ['a', 'b', 'c', 'd', 'e'].map((name) => ({ name })),
    );
    expect(pathsOf(calls)).toEqual([
      `${SEARCH}?startAt=0&maxResults=100&orderBy=key`,
      `${SEARCH}?startAt=100&maxResults=100&orderBy=key`,
      `${LABELS}?startAt=0&maxResults=1000`,
      `${LABELS}?startAt=2&maxResults=1000`,
      `${LABELS}?startAt=4&maxResults=1000`,
      STATUSES,
    ]);

    calls.length = 0;
    useFakeJira({
      ...JIRA_DATA,
      projects: [
        ...JIRA_DATA.projects.slice(0, 1),
        ...projects(1_050).slice(1),
      ],
      labels: Array.from({ length: 1_500 }, (_, index) => `l${String(index)}`),
    });
    const cut = await options(cookie, id, `?connection=${String(connection)}`);
    const cutBody = cut.body as { teams: unknown[]; labels: unknown[] };
    expect(cutBody.teams).toHaveLength(1_000);
    expect(cutBody.labels).toHaveLength(1_000);
  });

  it('never reads with an own key the project still stores', async () => {
    const { cookie, id, connection } = await setUpJira();
    await h.db
      .update(project)
      .set({
        trackerConnectionId: connection,
        trackerTokenCiphertext: 'v1:broken',
        trackerTokenSetAt: START,
      })
      .where(eq(project.id, id));
    expect(
      await options(cookie, id, `?connection=${String(connection)}`),
    ).toMatchObject({ status: 200 });
  });
});
