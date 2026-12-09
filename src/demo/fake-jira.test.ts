import { describe, expect, it } from 'vitest';
import type { JiraRequest } from '../trackers/jira.ts';
import {
  DEMO_JIRA,
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  FakeJiraSchema,
  fakeJira,
} from './fake-jira.ts';

const CREDENTIALS = {
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
};

const MYSELF = '/rest/api/3/myself';
const PROJECT = '/rest/api/3/project/ABC';

describe('fakeJira', () => {
  it('accepts only the demo site, email and token', async () => {
    const fake = fakeJira(DEMO_JIRA);
    const ask = (request: Partial<JiraRequest>) =>
      fake({ ...CREDENTIALS, method: 'GET', path: MYSELF, ...request });
    expect(await ask({})).toMatchObject({ status: 200 });
    expect(await ask({ email: 'other@example.com' })).toMatchObject({
      status: 401,
    });
    expect(await ask({ token: 'other', path: PROJECT })).toMatchObject({
      status: 401,
    });
    await expect(ask({ site: 'https://other.atlassian.net' })).rejects.toThrow(
      'fetch failed',
    );
  });

  it('answers the projects ABC and OPS, 404 for another key, with only the fields read', async () => {
    const fake = fakeJira(DEMO_JIRA);
    const ask = (path: string) => fake({ ...CREDENTIALS, method: 'GET', path });
    const abc = await ask(PROJECT);
    expect(abc.status).toBe(200);
    expect(JSON.parse(abc.body)).toEqual({ key: 'ABC' });
    expect(JSON.parse((await ask(MYSELF)).body)).toEqual({
      accountId: 'account-demo',
    });
    expect((await ask('/rest/api/3/project/OPS')).status).toBe(200);
    expect((await ask('/rest/api/3/project/NOPE')).status).toBe(404);
    expect((await ask('/rest/api/3/unknown')).status).toBe(404);
  });

  it('answers a forced status on a path', async () => {
    const fake = fakeJira({ ...DEMO_JIRA, answers: { [PROJECT]: 429 } });
    expect(
      await fake({ ...CREDENTIALS, method: 'GET', path: PROJECT }),
    ).toMatchObject({ status: 429 });
    expect(
      await fake({ ...CREDENTIALS, method: 'GET', path: MYSELF }),
    ).toMatchObject({ status: 200 });
  });

  it('gives each project issue types whose statuses have a category, and follows its schema', () => {
    expect(DEMO_JIRA.projects.map(({ key }) => key)).toEqual(['ABC', 'OPS']);
    for (const project of DEMO_JIRA.projects) {
      expect(project.issueTypes.length).toBeGreaterThan(0);
      for (const type of project.issueTypes) {
        expect(type.statuses.map(({ category }) => category)).toEqual([
          'new',
          'indeterminate',
          'done',
        ]);
      }
    }
    expect(FakeJiraSchema.parse(DEMO_JIRA)).toEqual(DEMO_JIRA);
    expect(() =>
      FakeJiraSchema.parse({
        ...DEMO_JIRA,
        projects: [
          {
            id: '1',
            key: 'X',
            name: 'X',
            issueTypes: [
              {
                id: '1',
                name: 'Task',
                statuses: [{ id: '1', name: 'Odd', category: 'other' }],
              },
            ],
          },
        ],
      }),
    ).toThrow(/category/);
  });
});

describe('fakeJira lists', () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => {
      const key = `P${String(index).padStart(4, '0')}`;
      return { id: String(index), key, name: `Project ${key}`, issueTypes: [] };
    });

  function asker(data: Parameters<typeof fakeJira>[0]) {
    const fake = fakeJira(data);
    return async (path: string, query: Record<string, string> = {}) => {
      const answer = await fake({ ...CREDENTIALS, method: 'GET', path, query });
      return {
        status: answer.status,
        body: JSON.parse(answer.body) as unknown,
      };
    };
  }

  it('pages the projects by key, at most 100 a page', async () => {
    const ask = asker({ ...DEMO_JIRA, projects: many(150) });
    const first = await ask('/rest/api/3/project/search', {
      startAt: '0',
      maxResults: '500',
      orderBy: 'key',
    });
    expect(first).toMatchObject({
      status: 200,
      body: { startAt: 0, maxResults: 100, total: 150, isLast: false },
    });
    const second = await ask('/rest/api/3/project/search', {
      startAt: '100',
      maxResults: '100',
    });
    expect(second).toMatchObject({
      body: {
        isLast: true,
        values: expect.arrayContaining([
          { id: '149', key: 'P0149', name: 'Project P0149' },
        ]) as unknown,
      },
    });
    expect(await asker(DEMO_JIRA)('/rest/api/3/project/search')).toMatchObject({
      body: {
        isLast: true,
        values: [
          { id: '10000', key: 'ABC', name: 'Alpha' },
          { id: '10010', key: 'OPS', name: 'Operations' },
        ],
      },
    });
  });

  it('pages the site labels, at most 1,000 a page', async () => {
    const labels = Array.from(
      { length: 1_200 },
      (_, index) => `l${String(index)}`,
    );
    const ask = asker({ ...DEMO_JIRA, labels });
    expect(
      await ask('/rest/api/3/label', { startAt: '0', maxResults: '5000' }),
    ).toMatchObject({ body: { maxResults: 1000, isLast: false } });
    expect(
      await ask('/rest/api/3/label', { startAt: '1000', maxResults: '1000' }),
    ).toMatchObject({ body: { isLast: true, total: 1200 } });
    expect(await asker(DEMO_JIRA)('/rest/api/3/label')).toMatchObject({
      body: { isLast: true, values: ['backend', 'factory'] },
    });
  });

  it("answers a project's statuses grouped by issue type, 404 for another key", async () => {
    const ask = asker(DEMO_JIRA);
    const answer = await ask('/rest/api/3/project/abc/statuses');
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual([
      expect.objectContaining({ name: 'Task', subtask: false }),
      expect.objectContaining({ name: 'Bug', subtask: false }),
    ]);
    expect(answer.body).toMatchObject([
      {
        statuses: [
          { name: 'To Do', statusCategory: { key: 'new' } },
          { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
          { name: 'Done', statusCategory: { key: 'done' } },
        ],
      },
      {},
    ]);
    expect(await ask('/rest/api/3/project/QA/statuses')).toMatchObject({
      status: 404,
    });
  });
});
