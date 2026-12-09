import { describe, expect, it } from 'vitest';
import { jiraSite, jiraTicket } from '../test/jira-collect.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import {
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  fakeJira,
} from './fake-jira.ts';

const CREDENTIALS = {
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
};

async function search(transport: JiraTransport, body: unknown) {
  const answer = await transport({
    ...CREDENTIALS,
    method: 'POST',
    path: '/rest/api/3/search/jql',
    body,
  });
  return { body: JSON.parse(answer.body) as Record<string, unknown> };
}

describe('the fake Jira links and versions', () => {
  it('answers the links and fix versions of a ticket, and the versions of a project page by page', async () => {
    const data = jiraSite([
      jiraTicket(1, {
        links: [
          { type: 'Blocks', inward: 'ABC-2' },
          { type: 'Relates', outward: 'OPS-9' },
        ],
        fixVersions: ['11', '99'],
      }),
      jiraTicket(2),
    ]);
    const versions = Array.from({ length: 51 }, (_, index) => ({
      id: String(index + 1),
      name: `v${String(index + 1)}`,
      ...(index === 10 ? { released: true, releaseDate: '2026-02-01' } : {}),
    }));
    const transport = fakeJira({
      ...data,
      projects: (data.projects ?? []).map((project) =>
        project.key === 'ABC' ? { ...project, versions } : project,
      ),
    });
    const { body } = await search(transport, {
      jql: 'project = "ABC" ORDER BY updated ASC, key ASC',
      fields: ['issuelinks', 'fixVersions'],
    });
    const [first] = body['issues'] as { fields: Record<string, unknown> }[];
    expect(first?.fields).toEqual({
      issuelinks: [
        {
          id: '20001-0',
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: { key: 'ABC-2' },
        },
        {
          id: '20001-1',
          type: { name: 'Relates', inward: 'Relates', outward: 'Relates' },
          outwardIssue: { key: 'OPS-9' },
        },
      ],
      fixVersions: [
        {
          id: '11',
          name: 'v11',
          archived: false,
          released: true,
          releaseDate: '2026-02-01',
          projectId: '10000',
        },
      ],
    });
    const page = async (startAt: string) => {
      const answer = await transport({
        ...CREDENTIALS,
        method: 'GET',
        path: '/rest/api/3/project/ABC/version',
        query: { startAt, maxResults: '100', orderBy: 'sequence' },
      });
      return JSON.parse(answer.body) as {
        values: { id: string }[];
        isLast: boolean;
      };
    };
    const one = await page('0');
    expect([one.values.length, one.isLast]).toEqual([50, false]);
    const two = await page('50');
    expect([two.values.map(({ id }) => id), two.isLast]).toEqual([
      ['51'],
      true,
    ]);
    expect(one.values[0]).toEqual({
      id: '1',
      name: 'v1',
      archived: false,
      released: false,
      projectId: '10000',
    });
  });
});
