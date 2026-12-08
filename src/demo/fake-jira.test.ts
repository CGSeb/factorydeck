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
