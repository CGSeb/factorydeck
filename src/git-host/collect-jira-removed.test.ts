import { describe, expect, it } from 'vitest';
import { T1, T2 } from '../test/git-host.ts';
import {
  bodiesOf,
  collectJira,
  collectJiraWith,
  jiraProject,
  jiraSite,
  jiraTicket,
  requestsOf,
} from '../test/jira-collect.ts';
import { storedProject, storedTickets } from '../test/linear-collect.ts';
import { outcomeContext } from '../test/outcome.ts';
import { fakeJira } from '../demo/fake-jira.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import { collectSummary } from './collect.ts';

const ctx = outcomeContext();

const T3 = '2026-03-08T10:00:00Z';
const BULK = '/rest/api/3/issue/bulkfetch';

const refs = async () => (await storedTickets(ctx)).map(({ ref }) => ref);

describe('an incremental Jira read', () => {
  it('removes the stored open tickets deleted, moved to OPS or without the label, and keeps the others', async () => {
    await jiraProject(ctx, {}, { label: 'factory' });
    const labelled = { labels: ['factory'] };
    const first = [1, 2, 3, 4, 5].map((number) => jiraTicket(number, labelled));
    await collectJira(ctx, jiraSite(first), T1);
    expect(await refs()).toEqual(['ABC-1', 'ABC-2', 'ABC-3', 'ABC-4', 'ABC-5']);
    const { calls } = await collectJira(
      ctx,
      jiraSite([
        jiraTicket(1, { ...labelled, summary: 'Updated', updated: T3 }),
        jiraTicket(2, labelled),
        jiraTicket(4, {
          ...labelled,
          key: 'OPS-9',
          formerKeys: ['ABC-4'],
          project: 'OPS',
        }),
        jiraTicket(5),
      ]),
      T3,
    );
    expect(bodiesOf(calls, BULK)).toEqual([
      {
        issueIdsOrKeys: ['ABC-2', 'ABC-3', 'ABC-4', 'ABC-5'],
        fields: ['project', 'labels', 'issuelinks', 'fixVersions'],
      },
    ]);
    expect(await refs()).toEqual(['ABC-1', 'ABC-2']);
    expect((await storedTickets(ctx))[0]?.title).toBe('Updated');
  });

  it('matches the re-read tickets by key, never by position, in batches of 100', async () => {
    await jiraProject(ctx);
    const many = Array.from({ length: 101 }, (_, index) =>
      jiraTicket(index + 1),
    );
    await collectJira(ctx, jiraSite(many), T1);
    const fake = fakeJira(jiraSite(many.slice(1)), () => new Date(T3));
    const reversed: JiraTransport = async (request) => {
      const answer = await fake(request);
      if (request.path !== BULK) return answer;
      const body = JSON.parse(answer.body) as { issues: unknown[] };
      return {
        ...answer,
        body: JSON.stringify({ issues: body.issues.reverse() }),
      };
    };
    const { result, calls } = await collectJiraWith(ctx, reversed, T3);
    expect(result.failures).toEqual([]);
    expect(
      bodiesOf(calls, BULK).map(
        ({ issueIdsOrKeys }) => (issueIdsOrKeys as string[]).length,
      ),
    ).toEqual([100, 1]);
    expect(await refs()).not.toContain('ABC-1');
    expect(await refs()).toHaveLength(100);
  });

  it('skips the tickets whose keys FactoryDeck cannot read, and prints them after the failures', async () => {
    await jiraProject(ctx);
    const odd = (key: string, number: number) =>
      jiraTicket(number, { key, id: `odd-${key}` });
    const keys = Array.from(
      { length: 12 },
      (_, index) => `AB_C-${String(index + 1)}`,
    );
    const { result, calls } = await collectJira(
      ctx,
      jiraSite([
        jiraTicket(1),
        ...keys.map((key, index) => odd(key, 100 + index)),
        odd('AB_C-1', 99),
      ]),
    );
    expect(await refs()).toEqual(['ABC-1']);
    expect(bodiesOf(calls, '/rest/api/3/changelog/bulkfetch')).toEqual([
      { issueIdsOrKeys: ['20001'], fieldIds: ['status'], maxResults: 1000 },
    ]);
    expect(result.skipped).toEqual([
      { project: expect.any(String) as string, name: 'app', keys },
    ]);
    expect(collectSummary(result).at(-1)).toBe(
      `Skipped 12 Jira tickets of app whose keys FactoryDeck cannot read: ${keys.slice(0, 10).join(', ')} and 2 more.`,
    );
  });

  it('says 1 Jira ticket when only one key is skipped', async () => {
    await jiraProject(ctx);
    const { result } = await collectJira(
      ctx,
      jiraSite([jiraTicket(1, { key: 'abc-1' })]),
    );
    expect(collectSummary(result).at(-1)).toBe(
      'Skipped 1 Jira ticket of app whose keys FactoryDeck cannot read: abc-1.',
    );
  });

  it('fails a renamed Jira project before any search, and removes no stored ticket', async () => {
    await jiraProject(ctx);
    await collectJira(ctx, jiraSite([jiraTicket(1), jiraTicket(2)]), T1);
    const renamed = jiraSite([], {
      projects: jiraSite().projects?.map((project) =>
        project.key === 'ABC'
          ? { ...project, key: 'ABD', formerKeys: ['ABC'] }
          : project,
      ),
    });
    const { result, calls } = await collectJiraWith(ctx, fakeJira(renamed), T2);
    const reason =
      'Jira project ABC is now ABD: update the project key in FactoryDeck and docs/agents/factory.yml.';
    expect(result.failures.map(({ reason }) => reason)).toEqual([reason]);
    expect(requestsOf(calls)).toEqual(['GET /rest/api/3/project/ABC']);
    expect(await refs()).toEqual(['ABC-1', 'ABC-2']);
    expect(await storedProject(ctx)).toMatchObject({
      error: reason,
      errorTracker: 'jira',
      syncedFrom: new Date(T1),
    });
  });

  it('fails when the search answers tickets of another project, and stores nothing', async () => {
    await jiraProject(ctx);
    await collectJira(ctx, jiraSite([jiraTicket(1)]), T1);
    const fake = fakeJira(
      jiraSite([jiraTicket(1, { summary: 'Moved', updated: T2 })]),
      () => new Date(T2),
    );
    const inAbd: JiraTransport = async (request) => {
      const answer = await fake(request);
      if (request.path !== '/rest/api/3/search/jql') return answer;
      return {
        ...answer,
        body: answer.body.replaceAll(
          '"project":{"key":"ABC"}',
          '"project":{"key":"ABD"}',
        ),
      };
    };
    const { result, calls } = await collectJiraWith(ctx, inAbd, T2);
    expect(result.failures.map(({ reason }) => reason)).toEqual([
      'Jira project ABC is now ABD: update the project key in FactoryDeck and docs/agents/factory.yml.',
    ]);
    expect(requestsOf(calls).at(-1)).toBe('POST /rest/api/3/search/jql');
    expect((await storedTickets(ctx)).map(({ title }) => title)).toEqual([
      'Ticket 1',
    ]);
  });
});
