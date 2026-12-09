import { describe, expect, it } from 'vitest';
import { trackerConnection } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import {
  FAKE_JIRA_RATE_LIMITED,
  FAKE_JIRA_UNREACHABLE,
  type FakeJiraData,
  fakeJira,
} from '../demo/fake-jira.ts';
import { T1, T2 } from '../test/git-host.ts';
import {
  FLOW,
  collectJira,
  collectJiraWith,
  jiraFactory,
  jiraProject,
  jiraSite,
  jiraTicket,
  requestsOf,
} from '../test/jira-collect.ts';
import type { FactoryTracker } from '../test/linear-collect.ts';
import { storedProject, storedTickets } from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import type { JiraAnswer, JiraTransport } from '../trackers/jira.ts';
import { collectionStatus } from './query.ts';
import { failureMessage } from './types.ts';

const ctx = outcomeContext();

const SEARCH = '/rest/api/3/search/jql';
const VERSIONS = '/rest/api/3/project/ABC/version';
const MOVED = jiraSite([jiraTicket(1, { summary: 'Moved', updated: T2 })]);

async function failedRun(transport: JiraTransport): Promise<string> {
  const { result } = await collectJiraWith(ctx, transport, T2);
  const reason = result.failures[0]?.reason ?? '';
  expect(result.failures).toEqual([
    {
      project: expect.any(String) as string,
      name: 'app',
      gitHost: 'github',
      tracker: 'jira',
      reason,
    },
  ]);
  const [shown] = (await collectionStatus(ctx.db())).failures;
  expect(shown).toMatchObject({ tracker: 'jira', reason });
  expect(failureMessage(shown ?? result.failures[0]!)).toBe(
    `Could not read Jira for app: ${reason.replace(/\.$/, '')}.`,
  );
  expect(await storedProject(ctx)).toMatchObject({
    error: reason,
    errorTracker: 'jira',
    syncedFrom: new Date(T1),
  });
  expect((await storedTickets(ctx)).map(({ title }) => title)).toEqual([
    'Ticket 1',
  ]);
  return reason;
}

async function collectedOnce(): Promise<string> {
  const root = await jiraProject(ctx);
  await collectJira(ctx, jiraSite([jiraTicket(1)]), T1);
  return root;
}

async function factoryOf(root: string, factory: FactoryTracker) {
  await writeFakeGitHostData(root, {
    ...githubData([], []),
    remoteFactory: jiraFactory(factory),
  });
}

function answering(
  transport: JiraTransport,
  path: string,
  answer: JiraAnswer,
): JiraTransport {
  return (request) =>
    request.path === path ? Promise.resolve(answer) : transport(request);
}

function body(status: number, value: unknown): JiraAnswer {
  return { status, headers: {}, body: JSON.stringify(value) };
}

describe('a Jira read that fails', () => {
  it.each([
    [
      'tracker.kind is not jira',
      { kind: 'linear' },
      'docs/agents/factory.yml does not set tracker.kind to jira.',
    ],
    [
      'tracker.team is another project',
      { team: 'OPS' },
      'docs/agents/factory.yml sets tracker.team to OPS, not ABC.',
    ],
    [
      'tracker.label is another label',
      { label: 'factory' },
      'docs/agents/factory.yml sets tracker.label to factory, not no label.',
    ],
    [
      'tracker.project is set',
      { project: 'Web app' },
      'docs/agents/factory.yml sets tracker.project, which Jira trackers do not use.',
    ],
  ])('fails before any Jira call when %s', async (_case, factory, reason) => {
    await factoryOf(await collectedOnce(), factory);
    const { result, calls } = await collectJiraWith(ctx, fakeJira(MOVED), T2);
    expect(result.failures.map(({ reason }) => reason)).toEqual([reason]);
    expect(calls).toEqual([]);
  });

  it('fails when a mapped status is a status of no issue type, in flow order, each name once', async () => {
    await factoryOf(await collectedOnce(), {
      states: {
        ...FLOW,
        needs_spec: 'Waiting',
        review: 'Paused',
        blocked: 'Waiting',
      },
    });
    const { result, calls } = await collectJiraWith(ctx, fakeJira(MOVED), T2);
    expect(result.failures.map(({ reason }) => reason)).toEqual([
      'Jira project ABC has no status for: Waiting, Paused.',
    ]);
    expect(requestsOf(calls)).toEqual([
      'GET /rest/api/3/project/ABC',
      'GET /rest/api/3/project/ABC/statuses',
    ]);
  });

  it.each<
    [
      string,
      Partial<FakeJiraData> | ((t: JiraTransport) => JiraTransport),
      string,
    ]
  >([
    [
      'refuses the email and token',
      { token: 'other' },
      "Jira refused the connection's email and API token.",
    ],
    [
      'has no such project',
      { answers: { '/rest/api/3/project/ABC': 404 } },
      'Jira has no project ABC that this account can read.',
    ],
    [
      'has no statuses for the project',
      { answers: { '/rest/api/3/project/ABC/statuses': 404 } },
      'Jira has no project ABC that this account can read.',
    ],
    [
      'reaches its rate limit',
      { fail: FAKE_JIRA_RATE_LIMITED },
      "Jira's rate limit is reached; the next collection will try again.",
    ],
    [
      'cannot be reached',
      { fail: FAKE_JIRA_UNREACHABLE },
      'Jira did not answer.',
    ],
    ['answers a 5xx', { answers: { [SEARCH]: 503 } }, 'Jira did not answer.'],
    [
      'answers what cannot be read',
      (t) => answering(t, SEARCH, { status: 200, headers: {}, body: '<html>' }),
      'Jira did not answer.',
    ],
    [
      'answers a page without its tickets',
      (t) => answering(t, SEARCH, body(200, { values: [] })),
      'Jira did not answer.',
    ],
    [
      'answers a ticket without its status',
      (t) =>
        answering(
          t,
          SEARCH,
          body(200, {
            issues: [{ id: '1', key: 'ABC-1', fields: { created: T1 } }],
          }),
        ),
      'Jira did not answer.',
    ],
    [
      'refuses with an error message',
      { answers: { [SEARCH]: 403 } },
      'Jira refused the request: Forced status 403.',
    ],
    [
      'refuses with a field error',
      (t) =>
        answering(
          t,
          SEARCH,
          body(400, { errorMessages: [], errors: { jql: 'Bad JQL.' } }),
        ),
      'Jira refused the request: Bad JQL.',
    ],
    [
      'refuses with nothing to read',
      (t) => answering(t, SEARCH, { status: 418, headers: {}, body: '' }),
      'Jira refused the request: HTTP 418.',
    ],
    [
      'answers 404 on a later request',
      (t) => answering(t, SEARCH, body(404, { errorMessages: ['Gone.'] })),
      'Jira refused the request: Gone.',
    ],
    [
      'answers 404 on the versions',
      (t) =>
        answering(
          t,
          VERSIONS,
          body(404, { errorMessages: ['No project could be found.'] }),
        ),
      'Jira refused the request: No project could be found.',
    ],
    [
      'answers versions without their list',
      (t) => answering(t, VERSIONS, body(200, { isLast: true })),
      'Jira did not answer.',
    ],
    [
      'answers versions without a boolean isLast',
      (t) => answering(t, VERSIONS, body(200, { values: [], isLast: 'yes' })),
      'Jira did not answer.',
    ],
    [
      'answers a 5xx on the versions',
      { answers: { [VERSIONS]: 503 } },
      'Jira did not answer.',
    ],
  ])('fails when Jira %s', async (_case, change, reason) => {
    await collectedOnce();
    const transport =
      typeof change === 'function'
        ? change(fakeJira(MOVED, () => new Date(T2)))
        : fakeJira({ ...MOVED, ...change }, () => new Date(T2));
    expect(await failedRun(transport)).toBe(reason);
  });

  it('fails when the token cannot be decrypted', async () => {
    await collectedOnce();
    await ctx
      .db()
      .update(trackerConnection)
      .set({ tokenCiphertext: 'v1:broken' });
    expect(await failedRun(fakeJira(MOVED))).toBe(
      'The Jira API token cannot be decrypted: set it again.',
    );
  });

  it('stops at a 429 without waiting for Retry-After or asking again', async () => {
    await collectedOnce();
    const { calls } = await collectJiraWith(
      ctx,
      fakeJira({ ...MOVED, answers: { [SEARCH]: 429 } }),
      T2,
    );
    expect(requestsOf(calls).filter((call) => call.endsWith(SEARCH))).toEqual([
      `POST ${SEARCH}`,
    ]);
    expect(calls).toHaveLength(3);
  });

  it('fails past 400 requests in one run, the project and statuses requests included', async () => {
    await collectedOnce();
    const endless: JiraTransport = (request) =>
      request.path === SEARCH
        ? Promise.resolve(body(200, { issues: [], nextPageToken: 'again' }))
        : fakeJira(MOVED)(request);
    const { calls } = await collectJiraWith(ctx, endless, T2);
    expect(calls).toHaveLength(400);
    expect(await failedRun(endless)).toBe(
      'Jira has more tickets than one collection reads (400 requests); add a Jira label filter.',
    );
  });

  it('counts the versions requests in the 400 requests of a run', async () => {
    await collectedOnce();
    const endless: JiraTransport = (request) =>
      request.path === VERSIONS
        ? Promise.resolve(
            body(200, {
              values: [{ id: request.query?.['startAt'] ?? '', name: 'v' }],
              isLast: false,
            }),
          )
        : fakeJira(MOVED, () => new Date(T2))(request);
    const { calls } = await collectJiraWith(ctx, endless, T2);
    const versions = calls.filter(({ path }) => path === VERSIONS);
    expect(calls).toHaveLength(400);
    expect(versions).toHaveLength(396);
    expect(versions.slice(0, 2).map(({ query }) => query)).toEqual([
      { startAt: '0', maxResults: '50', orderBy: 'sequence' },
      { startAt: '1', maxResults: '50', orderBy: 'sequence' },
    ]);
    expect(await failedRun(endless)).toBe(
      'Jira has more tickets than one collection reads (400 requests); add a Jira label filter.',
    );
  });
});
