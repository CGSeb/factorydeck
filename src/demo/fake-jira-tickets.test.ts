import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { T0, T1, T2 } from '../test/git-host.ts';
import { change, jiraSite, jiraTicket } from '../test/jira-collect.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import {
  DEMO_JIRA_EMAIL,
  DEMO_JIRA_SITE,
  DEMO_JIRA_TOKEN,
  FAKE_JIRA_RATE_LIMITED,
  FAKE_JIRA_UNREACHABLE,
  type FakeJiraData,
  fakeJira,
} from './fake-jira.ts';
import { fakeJiraFile } from './fake-jira-fetch.ts';

const CREDENTIALS = {
  site: DEMO_JIRA_SITE,
  email: DEMO_JIRA_EMAIL,
  token: DEMO_JIRA_TOKEN,
};

async function post(transport: JiraTransport, path: string, body: unknown) {
  const answer = await transport({
    ...CREDENTIALS,
    method: 'POST',
    path,
    body,
  });
  return {
    status: answer.status,
    headers: answer.headers,
    body: JSON.parse(answer.body) as Record<string, unknown>,
  };
}

const search = (transport: JiraTransport, body: Record<string, unknown>) =>
  post(transport, '/rest/api/3/search/jql', body);

const keys = (body: Record<string, unknown>) =>
  (body['issues'] as { key: string }[]).map(({ key }) => key);

const SITE = jiraSite([
  jiraTicket(2, { updated: T1, labels: ['factory'] }),
  jiraTicket(1, { updated: T1 }),
  jiraTicket(3, {
    updated: T2,
    assignee: 'Ada',
    status: 'Done',
    changelog: [
      change('10', T1, 'To Do', 'In Progress'),
      change('11', T2, 'In Progress', 'Done'),
    ],
  }),
  jiraTicket(4, { key: 'OPS-4', project: 'OPS', formerKeys: ['ABC-4'] }),
]);

describe('the fake Jira tickets', () => {
  it('answers the JQL forms the reader sends, in update then key order', async () => {
    const fake = fakeJira(SITE, () => new Date(T2));
    const all = await search(fake, {
      jql: 'project = "ABC" ORDER BY updated ASC, key ASC',
    });
    expect(keys(all.body)).toEqual(['ABC-1', 'ABC-2', 'ABC-3']);
    const labelled = await search(fake, {
      jql: 'project = "ABC" AND labels = "factory" ORDER BY updated ASC, key ASC',
    });
    expect(keys(labelled.body)).toEqual(['ABC-2']);
    const recent = await search(fake, {
      jql: 'project = "ABC" AND updated >= "-60m" ORDER BY updated ASC, key ASC',
    });
    expect(keys(recent.body)).toEqual(['ABC-3']);
    expect((await search(fake, { jql: 'project = ABC' })).status).toBe(400);
    expect(
      (
        await search(fake, {
          jql: 'project = "NOPE" ORDER BY updated ASC, key ASC',
        })
      ).status,
    ).toBe(400);
  });

  it('answers only the fields asked, with the status category, by pages', async () => {
    const fake = fakeJira(SITE, () => new Date(T2));
    const first = await search(fake, {
      jql: 'project = "ABC" ORDER BY updated ASC, key ASC',
      fields: ['status', 'assignee'],
      maxResults: 2,
    });
    expect(first.body).toEqual({
      issues: [
        expect.objectContaining({ key: 'ABC-1' }),
        expect.objectContaining({ key: 'ABC-2' }),
      ],
      nextPageToken: 'page-2',
      isLast: false,
    });
    const second = await search(fake, {
      jql: 'project = "ABC" ORDER BY updated ASC, key ASC',
      fields: ['status', 'assignee'],
      maxResults: 2,
      nextPageToken: 'page-2',
    });
    expect(second.body).toEqual({
      issues: [
        {
          id: '20003',
          key: 'ABC-3',
          fields: {
            status: {
              id: '7',
              name: 'Done',
              statusCategory: { key: 'done', colorName: 'green' },
            },
            assignee: { displayName: 'Ada' },
          },
        },
      ],
      isLast: true,
    });
  });

  it('answers the status changelogs by pages, grouped by ticket', async () => {
    const fake = fakeJira(SITE);
    const path = '/rest/api/3/changelog/bulkfetch';
    const first = await post(fake, path, {
      issueIdsOrKeys: ['20003', 'ABC-1'],
      fieldIds: ['status'],
      maxResults: 1,
    });
    expect(first.body).toEqual({
      issueChangeLogs: [
        {
          issueId: '20003',
          changeHistories: [
            expect.objectContaining({ id: '10', created: Date.parse(T1) }),
          ],
        },
      ],
      nextPageToken: 'page-1',
    });
    const second = await post(fake, path, {
      issueIdsOrKeys: ['20003', 'ABC-1'],
      fieldIds: ['status'],
      maxResults: 1,
      nextPageToken: 'page-1',
    });
    expect(second.body).toEqual({
      issueChangeLogs: [
        {
          issueId: '20003',
          changeHistories: [expect.objectContaining({ id: '11' })],
        },
      ],
    });
  });

  it('answers a bulk fetch by key, a moved ticket under its new key, a deleted one as an error', async () => {
    const answer = await post(fakeJira(SITE), '/rest/api/3/issue/bulkfetch', {
      issueIdsOrKeys: ['ABC-1', 'ABC-4', 'ABC-9'],
      fields: ['project'],
    });
    expect(answer.body).toEqual({
      issues: [
        { id: '20001', key: 'ABC-1', fields: { project: { key: 'ABC' } } },
        { id: '20004', key: 'OPS-4', fields: { project: { key: 'OPS' } } },
      ],
      issueErrors: [expect.objectContaining({ issueIdsOrKeys: ['ABC-9'] })],
    });
    expect(
      (
        await post(fakeJira(SITE), '/rest/api/3/issue/bulkfetch', {
          issueIdsOrKeys: Array.from(
            { length: 101 },
            (_, index) => `ABC-${String(index + 1)}`,
          ),
        })
      ).status,
    ).toBe(400);
  });

  it('fails every request as asked, after checking the credentials', async () => {
    const asked = (fail: string) =>
      fakeJira({ ...SITE, fail })({
        ...CREDENTIALS,
        method: 'GET',
        path: '/rest/api/3/project/ABC',
      });
    await expect(asked(FAKE_JIRA_UNREACHABLE)).rejects.toThrow('fetch failed');
    expect(await asked(FAKE_JIRA_RATE_LIMITED)).toMatchObject({
      status: 429,
      headers: { 'retry-after': '30' },
    });
    expect(await asked('Field labels is invalid.')).toMatchObject({
      status: 400,
      body: JSON.stringify({
        errorMessages: ['Field labels is invalid.'],
        errors: {},
      }),
    });
  });

  it('logs each request to its log file, and answers from a JSON file read at each request', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'fake-jira-'));
    try {
      const log = join(folder, 'calls.jsonl');
      const file = join(folder, 'jira.json');
      const data: FakeJiraData = {
        ...jiraSite([jiraTicket(1, { created: T0 })]),
        log,
      };
      await writeFile(file, JSON.stringify(data));
      const transport = fakeJiraFile(file);
      const body = { jql: 'project = "ABC" ORDER BY updated ASC, key ASC' };
      expect(keys((await search(transport, body)).body)).toEqual(['ABC-1']);
      await writeFile(file, JSON.stringify({ ...data, tickets: [] }));
      expect(keys((await search(transport, body)).body)).toEqual([]);
      const lines = (await readFile(log, 'utf8')).trim().split('\n');
      expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
        { method: 'POST', path: '/rest/api/3/search/jql', body },
        { method: 'POST', path: '/rest/api/3/search/jql', body },
      ]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
