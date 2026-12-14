import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { project, trackerConnection } from '../db/schema.ts';
import { FAKE_JIRA_HANG } from '../demo/fake-jira.ts';
import { everyWay } from '../demo/jira-demo-questions.ts';
import type { Clock } from '../trackers/deadline.ts';
import type { JiraRequest } from '../trackers/jira.ts';
import { projectTrackerStore } from '../trackers/project-trackers.ts';
import {
  OPEN_STATUSES,
  answering,
  closeCalls,
  closeSite,
  collectClosing,
  isMove,
  isRead,
  jiraAnswer,
  jiraWith,
  slugOf,
  statusOf,
  unclosedOf,
} from '../test/jira-close.ts';
import { jiraTicket } from '../test/jira-collect.ts';
import { merged } from '../test/linear-close.ts';
import { outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();

const NO_DONE = everyWay(OPEN_STATUSES);
const T3 = '2026-03-06T10:00:00Z';
const SEARCH = '/rest/api/3/search/jql';

function inReview(number: number) {
  return jiraTicket(number, { status: 'In Review' });
}

const TWO = [merged(20, 'ABC-12'), merged(21, 'ABC-13')];

async function twoTickets() {
  await jiraWith(ctx, TWO);
  return closeSite([inReview(12), inReview(13)]);
}

function isSearch({ path }: JiraRequest): boolean {
  return path === SEARCH;
}

describe('failures while closing Jira tickets', () => {
  it('fails only the ticket Jira does not know, and goes on with the next', async () => {
    const data = await twoTickets();
    const { result, calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-13'), () =>
          jiraAnswer(404, { errorMessages: ['Issue does not exist'] }),
        ),
    });
    expect(result.failures).toEqual([]);
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira has no ticket ABC-13.`,
    ]);
    expect(closeCalls(calls)).toEqual([
      'read ABC-13',
      'read ABC-12',
      'move ABC-12',
    ]);
    expect(statusOf(data, 'ABC-12')).toBe('Done');
  });

  it('logs Jira’s message for a move a transition screen refuses, and goes on', async () => {
    const data = await twoTickets();
    const { result } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isMove('ABC-13'), () =>
          jiraAnswer(400, {
            errorMessages: ['Field Resolution is required.'],
            errors: {},
          }),
        ),
    });
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira refused the request: Field Resolution is required.`,
    ]);
    expect(statusOf(data, 'ABC-13')).toBe('In Review');
    expect(statusOf(data, 'ABC-12')).toBe('Done');
    expect(await unclosedOf(ctx)).toEqual([]);
  });

  it.each([
    [401, "Jira refused the project's email and API token."],
    [403, "The project's Jira account cannot write to ABC's tickets."],
    [429, "Jira's rate limit is reached; try again in a few minutes."],
    [503, 'Jira did not answer.'],
  ])(
    'stops the pass on a %i, keeping listed tickets on the list',
    async (status, message) => {
      await jiraWith(ctx, TWO);
      const data = closeSite([inReview(12), inReview(13)], NO_DONE);
      await collectClosing(ctx, data);
      expect(await unclosedOf(ctx)).toEqual(['ABC-12', 'ABC-13']);
      const { result, calls } = await collectClosing(ctx, data, {
        at: T3,
        transport: (inner) =>
          answering(inner, isRead('ABC-13'), () =>
            jiraAnswer(status, { errorMessages: ['No'] }),
          ),
      });
      expect(result.failures).toEqual([]);
      expect(result.ticketCloseFailures).toEqual([
        `Could not close ABC-13 of ${await slugOf(ctx)}: ${message}`,
      ]);
      expect(closeCalls(calls)).toEqual(['read ABC-13']);
      expect(await unclosedOf(ctx)).toEqual(['ABC-12', 'ABC-13']);
    },
  );

  it('stops the pass on a read it cannot read', async () => {
    const data = await twoTickets();
    const { result, calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-13'), () =>
          jiraAnswer(200, { key: 'ABC-13', fields: {} }),
        ),
    });
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira did not answer.`,
    ]);
    expect(closeCalls(calls)).toEqual(['read ABC-13']);
    expect(statusOf(data, 'ABC-12')).toBe('In Review');
  });

  it('fails only the ticket whose answer is a redirect', async () => {
    const data = await twoTickets();
    const { result } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-13'), () => jiraAnswer(302, undefined)),
    });
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira did not answer.`,
    ]);
    expect(statusOf(data, 'ABC-12')).toBe('Done');
  });

  it('stops the pass when a request outlasts its 30 seconds on the collection clock', async () => {
    await jiraWith(ctx, TWO);
    const data = closeSite([inReview(12), inReview(13)], undefined, {
      answers: { '/rest/api/3/issue/ABC-13': FAKE_JIRA_HANG },
    });
    const timers: { ms: number; fire: () => void }[] = [];
    const jiraClock: Clock = (ms) => {
      let fire = () => {};
      const elapsed = new Promise<void>((resolve) => {
        fire = resolve;
      });
      timers.push({ ms, fire });
      return { elapsed, clear: () => {} };
    };
    const { result, calls } = await collectClosing(ctx, data, {
      jiraClock,
      transport: (inner) =>
        answering(inner, isRead('ABC-13'), (request) => {
          timers.at(-1)?.fire();
          return inner(request);
        }),
    });
    expect(timers.at(-1)?.ms).toBe(30_000);
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira did not answer.`,
    ]);
    expect(closeCalls(calls)).toEqual(['read ABC-13']);
  });

  it('keeps the email and API token out of the logged line', async () => {
    const data = await twoTickets();
    const { result } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isMove('ABC-13'), (request) =>
          jiraAnswer(400, {
            errorMessages: [`${request.email} with ${request.token} refused`],
          }),
        ),
    });
    expect(result.ticketCloseFailures).toEqual([
      `Could not close ABC-13 of ${await slugOf(ctx)}: Jira refused the request: *** with *** refused.`,
    ]);
  });

  it('skips the pass when the tracker changed since the run started', async () => {
    const data = await twoTickets();
    const { calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isSearch, async () => {
          await ctx
            .db()
            .update(project)
            .set({ trackerChanges: sql`${project.trackerChanges} + 1` });
        }),
    });
    expect(closeCalls(calls)).toEqual([]);
    expect(statusOf(data, 'ABC-12')).toBe('In Review');
  });

  it.each([
    ['email', { email: 'someone@example.com' }],
    ['API token', { tokenSetAt: new Date(T3) }],
  ])(
    'skips the pass when the connection’s %s changed since the run started',
    async (_what, change) => {
      const data = await twoTickets();
      const { calls } = await collectClosing(ctx, data, {
        transport: (inner) =>
          answering(inner, isSearch, async () => {
            await ctx.db().update(trackerConnection).set(change);
          }),
      });
      expect(closeCalls(calls)).toEqual([]);
      expect(statusOf(data, 'ABC-13')).toBe('In Review');
    },
  );

  it('writes no list when the tracker changes during the pass', async () => {
    await jiraWith(ctx, TWO);
    const data = closeSite([inReview(12), inReview(13)], NO_DONE);
    const { calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-12'), async () => {
          await ctx
            .db()
            .update(project)
            .set({ trackerChanges: sql`${project.trackerChanges} + 1` });
        }),
    });
    expect(closeCalls(calls)).toEqual(['read ABC-13', 'read ABC-12']);
    expect(await unclosedOf(ctx)).toEqual([]);
  });

  it('empties the list when the project’s tracker changes', async () => {
    await jiraWith(ctx, TWO);
    const data = closeSite([inReview(12), inReview(13)], NO_DONE);
    await collectClosing(ctx, data);
    expect(await unclosedOf(ctx)).toEqual(['ABC-12', 'ABC-13']);
    const [row] = await ctx.db().select({ id: project.id }).from(project);
    if (row === undefined) throw new Error('No project');
    const saved = await projectTrackerStore(ctx.db()).save(row.id, {
      connection: null,
    });
    expect(saved).toBe('saved');
    expect(await unclosedOf(ctx)).toEqual([]);
  });
});
