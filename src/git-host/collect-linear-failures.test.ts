import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { fakeCollectionInProcess } from '../demo/fake-git-host-token.ts';
import {
  FAKE_RATE_LIMITED,
  FAKE_UNREACHABLE,
  fakeLinear,
} from '../demo/fake-linear.ts';
import { secretKey } from '../team/token-cipher.ts';
import { T1, T2 } from '../test/git-host.ts';
import {
  type FactoryTracker,
  type LinearChoice,
  STATUSES,
  collectLinear,
  collectWith,
  linearFactory,
  linearProject,
  storedProject,
  storedTickets,
  ticket,
  workspace,
} from '../test/linear-collect.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { collect } from './collect.ts';
import { FACTORY_NOT_JIRA } from '../trackers/project-tracker-types.ts';
import { collectionStatus } from './query.ts';
import { failureMessage } from './types.ts';

const ctx = outcomeContext();

async function failedRun(transport: LinearTransport): Promise<string> {
  const { result } = await collectWith(ctx, transport, T2);
  const reason = result.failures[0]?.reason ?? '';
  expect(result.failures).toEqual([
    {
      project: expect.any(String) as string,
      name: 'app',
      gitHost: 'github',
      tracker: 'linear',
      reason,
    },
  ]);
  const [shown] = (await collectionStatus(ctx.db())).failures;
  expect(shown).toMatchObject({ tracker: 'linear', reason });
  expect(failureMessage(shown ?? result.failures[0]!)).toBe(
    `Could not read Linear for app: ${reason.replace(/\.$/, '')}.`,
  );
  expect(await storedProject(ctx)).toMatchObject({
    error: reason,
    errorTracker: 'linear',
    syncedFrom: new Date(T1),
  });
  expect((await storedTickets(ctx)).map(({ title }) => title)).toEqual([
    'Ticket 1',
  ]);
  return reason;
}

async function collectedOnce(
  factory: FactoryTracker = {},
  choice: LinearChoice = {},
): Promise<void> {
  await linearProject(ctx, factory, choice);
  await collectLinear(ctx, workspace([ticket(1)]), T1);
}

const MOVED = workspace([ticket(1, { title: 'Moved', updatedAt: T2 })]);

describe('a Linear read that fails', () => {
  it.each([
    [
      'tracker.kind is not linear',
      { kind: 'jira' },
      'docs/agents/factory.yml does not set tracker.kind to linear.',
    ],
    [
      'tracker.team is another team',
      { team: 'OPS' },
      'docs/agents/factory.yml sets tracker.team to OPS, not ENG.',
    ],
    [
      'tracker.project is another project',
      { project: 'Mobile app' },
      'docs/agents/factory.yml sets tracker.project to Mobile app, not no project.',
    ],
    [
      'tracker.label is another label',
      { label: 'agents' },
      'docs/agents/factory.yml sets tracker.label to agents, not no label.',
    ],
    [
      'a mapped status is missing',
      { states: { ...STATUSES, needs_spec: 'Spec me', blocked: 'Stuck' } },
      'Linear team ENG has no status for: Spec me, Stuck.',
    ],
  ])('stores nothing when %s', async (_case, drift, reason) => {
    const root = await linearProject(ctx);
    await collectLinear(ctx, workspace([ticket(1)]), T1);
    await writeFakeGitHostData(root, {
      ...githubData([], []),
      remoteFactory: linearFactory(drift),
    });
    expect(await failedRun(fakeLinear(MOVED))).toBe(reason);
  });

  it('stores the tracker factory.yml names even when it no longer matches the connection, so the connection can follow it', async () => {
    const root = await linearProject(ctx);
    await collectLinear(ctx, workspace([ticket(1)]), T1);
    await writeFakeGitHostData(root, {
      ...githubData([], []),
      remoteFactory: linearFactory({ kind: 'jira', team: 'OPS' }),
    });
    await failedRun(fakeLinear(MOVED));
    expect(await storedProject(ctx)).toMatchObject({
      trackerKind: 'jira',
      trackerTeam: 'OPS',
    });
  });

  it('accepts factory settings that match, in any letter case for the team', async () => {
    await linearProject(
      ctx,
      { team: 'eng', project: 'Web app', label: 'factory' },
      {
        project: { id: 'project-web', name: 'Web app' },
        label: 'factory',
      },
    );
    await collectLinear(
      ctx,
      workspace([ticket(1, { project: 'project-web', labels: ['factory'] })]),
    );
    expect(await storedTickets(ctx)).toHaveLength(1);
  });

  it('fails when the team no longer exists', async () => {
    await collectedOnce();
    expect(
      await failedRun(fakeLinear({ ...MOVED, teams: MOVED.teams.slice(1) })),
    ).toBe('The Linear team ENG no longer exists.');
  });

  it.each([
    [
      'refuses the key',
      { key: 'lin_other' },
      "Linear refused the project's API key.",
    ],
    [
      'reaches its rate limit',
      { fail: FAKE_RATE_LIMITED },
      "Linear's rate limit is reached; the next collection will try again.",
    ],
    ['does not answer', { fail: FAKE_UNREACHABLE }, 'Linear did not answer.'],
    [
      'refuses the request',
      { fail: 'Query too complex' },
      'Linear refused the request: Query too complex.',
    ],
  ])('fails when Linear %s', async (_case, change, reason) => {
    await collectedOnce();
    expect(await failedRun(fakeLinear({ ...MOVED, ...change }))).toBe(reason);
  });

  it('reads a Jira connection as Jira, with no Linear call, when factory.yml says linear', async () => {
    await collectedOnce();
    await ctx.db().update(trackerConnection).set({ kind: 'jira' });
    const { result, calls } = await collectWith(ctx, fakeLinear(MOVED), T2);
    expect(
      result.failures.map(({ tracker, reason }) => [tracker, reason]),
    ).toEqual([['jira', FACTORY_NOT_JIRA.message]]);
    expect(calls).toEqual([]);
    expect((await storedTickets(ctx)).map(({ title }) => title)).toEqual([
      'Ticket 1',
    ]);
  });

  it('fails when the key cannot be decrypted', async () => {
    await collectedOnce({}, { ownKey: 'lin_api_demo_factorydeck' });
    await ctx.db().update(project).set({ trackerTokenCiphertext: 'v1:broken' });
    expect(await failedRun(fakeLinear(MOVED))).toBe(
      'The Linear API key cannot be decrypted: set it again.',
    );
  });

  it('fails past 400 requests in one run', async () => {
    await collectedOnce();
    const fake = fakeLinear(MOVED);
    let sent = 0;
    const reason = await failedRun(async (request) => {
      sent += 1;
      const answer = await fake(request);
      if (!request.query.startsWith('query FactoryDeckIssues(')) {
        return answer;
      }
      return {
        ...answer,
        body: {
          data: {
            issues: {
              nodes: [],
              pageInfo: { hasNextPage: true, endCursor: String(sent) },
            },
          },
        },
      };
    });
    expect(reason).toBe(
      'Linear has more tickets than one collection reads (400 requests); add a Linear project or label filter.',
    );
    expect(sent).toBe(400);
  });

  it('reads the same changes again at the next run', async () => {
    await collectedOnce();
    await collectWith(ctx, fakeLinear({ ...MOVED, fail: 'Boom' }), T2);
    const { calls } = await collectLinear(ctx, MOVED, '2026-03-06T10:00:00Z');
    expect(
      calls.find(({ query }) => query.startsWith('query FactoryDeckIssues('))
        ?.variables['filter'],
    ).toMatchObject({ updatedAt: { gte: new Date(T1).toISOString() } });
    expect(await storedProject(ctx)).toMatchObject({
      error: null,
      errorTracker: null,
    });
    expect((await storedTickets(ctx))[0]?.title).toBe('Moved');
  });

  it('fails without a secret key before any Linear call, as a git host failure', async () => {
    await linearProject(ctx);
    const calls: unknown[] = [];
    const result = await collect(ctx.db(), {
      ...fakeCollectionInProcess(),
      secretKey: secretKey(undefined),
      linear: (request) => {
        calls.push(request);
        return fakeLinear(MOVED)(request);
      },
      now: () => new Date(T2),
    });
    expect(result.failures).toMatchObject([
      {
        tracker: null,
        reason: 'No secret key: set FACTORYDECK_SECRET_KEY',
      },
    ]);
    expect(calls).toEqual([]);
    expect(await storedProject(ctx)).toMatchObject({ errorTracker: null });
  });
});
