import { describe, expect, it } from 'vitest';
import type { JiraAnswer, JiraRequest, JiraTransport } from './jira.ts';
import { jiraClient } from './jira-client.ts';
import {
  fixVersionMilestone,
  jiraVersion,
  projectVersions,
  releaseDateOf,
} from './jira-versions.ts';

const CREDENTIALS = {
  site: 'https://example.atlassian.net',
  email: 'demo@example.com',
  token: 'jira_api_demo_factorydeck',
};

function version(
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { id, name, released: false, archived: false, ...extra };
}

function answer(body: unknown): Promise<JiraAnswer> {
  return Promise.resolve({
    status: 200,
    headers: {},
    body: JSON.stringify(body),
  });
}

function clientOn(transport: JiraTransport) {
  const calls: JiraRequest[] = [];
  const client = jiraClient({
    transport: (request) => {
      calls.push(request);
      return transport(request);
    },
    credentials: CREDENTIALS,
  });
  return { client, calls };
}

describe('a Jira version', () => {
  it('keeps an id that is a positive 32-bit integer', () => {
    expect(jiraVersion(version('10001', '1.0'))?.id).toBe(10001);
    expect(jiraVersion(version('2147483647', 'max'))?.id).toBe(2147483647);
    expect(jiraVersion(version('2147483648', 'over'))).toBeUndefined();
    expect(jiraVersion(version('0', 'zero'))).toBeUndefined();
    expect(jiraVersion(version('-3', 'negative'))).toBeUndefined();
    expect(jiraVersion(version('1.5', 'decimal'))).toBeUndefined();
    expect(jiraVersion(version('v1', 'letters'))).toBeUndefined();
    expect(jiraVersion({ name: 'none' })).toBeUndefined();
  });

  it('is closed when released or archived', () => {
    expect(jiraVersion(version('1', 'a'))?.open).toBe(true);
    expect(jiraVersion(version('1', 'a', { released: true }))?.open).toBe(
      false,
    );
    expect(jiraVersion(version('1', 'a', { archived: true }))?.open).toBe(
      false,
    );
  });

  it('reads only a yyyy-mm-dd release date that exists', () => {
    expect(releaseDateOf('2026-03-15')).toBe('2026-03-15');
    expect(releaseDateOf('2026-02-30')).toBeNull();
    expect(releaseDateOf('2026-3-15')).toBeNull();
    expect(releaseDateOf('15/03/2026')).toBeNull();
    expect(releaseDateOf('2026-03-15T10:00:00Z')).toBeNull();
    expect(releaseDateOf(undefined)).toBeNull();
  });
});

describe("a Jira ticket's milestone", () => {
  it('is null without a fix version', () => {
    expect(fixVersionMilestone(undefined)).toBeNull();
    expect(fixVersionMilestone([])).toBeNull();
  });

  it('is the open fix version released first, those without a date last, then by name', () => {
    expect(
      fixVersionMilestone([
        version('1', 'later', { releaseDate: '2026-05-01' }),
        version('2', 'undated'),
        version('3', 'b-soon', { releaseDate: '2026-04-01' }),
        version('4', 'a-soon', { releaseDate: '2026-04-01' }),
        version('5', 'released', { released: true, releaseDate: '2026-01-01' }),
      ]),
    ).toBe(4);
    expect(
      fixVersionMilestone([
        version('1', 'b'),
        version('2', 'a'),
        version('3', 'B'),
      ]),
    ).toBe(3);
  });

  it('is the closed fix version released last when all are closed, then the last by name', () => {
    expect(
      fixVersionMilestone([
        version('1', 'old', { released: true, releaseDate: '2026-01-01' }),
        version('2', 'undated', { archived: true }),
        version('3', 'a-new', { released: true, releaseDate: '2026-02-01' }),
        version('4', 'b-new', { archived: true, releaseDate: '2026-02-01' }),
      ]),
    ).toBe(4);
    expect(
      fixVersionMilestone([
        version('1', 'a', { released: true }),
        version('2', 'b', { archived: true }),
      ]),
    ).toBe(2);
  });

  it('ignores a fix version whose id is skipped and treats a malformed date as none', () => {
    expect(
      fixVersionMilestone([
        version('2147483648', 'too big', { releaseDate: '2026-01-01' }),
        version('7', 'undated', { releaseDate: '2026-02-30' }),
        version('8', 'dated', { releaseDate: '2026-06-01' }),
      ]),
    ).toBe(8);
    expect(fixVersionMilestone([version('99999999999', 'too big')])).toBeNull();
  });
});

describe("a Jira project's versions", () => {
  it('become milestones, page after page until isLast', async () => {
    const pages = [
      {
        values: [
          version('10', '1.0', { released: true, releaseDate: '2026-01-10' }),
          version('11', '1.1', { releaseDate: '2026-05-01' }),
        ],
        isLast: false,
      },
      {
        values: [
          version('9', '0.9', { archived: true }),
          version('2147483648', 'too big'),
          version('12', '2.0', { releaseDate: 'soon' }),
          version('10', 'again'),
        ],
        isLast: true,
      },
    ];
    const { client, calls } = clientOn((request) =>
      answer(pages[request.query?.['startAt'] === '0' ? 0 : 1]),
    );
    expect(await projectVersions(client, 'ABC')).toEqual([
      { id: 10, title: '1.0', state: 'closed', dueOn: '2026-01-10' },
      { id: 11, title: '1.1', state: 'open', dueOn: '2026-05-01' },
      { id: 9, title: '0.9', state: 'closed', dueOn: null },
      { id: 12, title: '2.0', state: 'open', dueOn: null },
    ]);
    expect(
      calls.map(({ method, path, query }) => ({ method, path, query })),
    ).toEqual([
      {
        method: 'GET',
        path: '/rest/api/3/project/ABC/version',
        query: { startAt: '0', maxResults: '50', orderBy: 'sequence' },
      },
      {
        method: 'GET',
        path: '/rest/api/3/project/ABC/version',
        query: { startAt: '2', maxResults: '50', orderBy: 'sequence' },
      },
    ]);
  });

  it.each([
    ['without a values list', { isLast: true }],
    ['with values that are not a list', { values: {}, isLast: true }],
    ['without isLast', { values: [] }],
    ['with an isLast that is not a boolean', { values: [], isLast: 'true' }],
    ['that is not an object', []],
  ])('cannot be read from an answer %s', async (_case, body) => {
    const { client } = clientOn(() => answer(body));
    await expect(projectVersions(client, 'ABC')).rejects.toThrow(
      'Jira did not answer.',
    );
  });
});
