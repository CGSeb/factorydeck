import { describe, expect, it } from 'vitest';
import { writeFakeGitHostData } from '../demo/fake-git-host.ts';
import { everyWay } from '../demo/jira-demo-questions.ts';
import {
  OPEN_STATUSES,
  STATUS_NAMES,
  answering,
  closeCalls,
  closeSite,
  collectClosing,
  isRead,
  jiraWith,
  setUnclosed,
  statusOf,
  unclosedOf,
} from '../test/jira-close.ts';
import { change, jiraFactory, jiraTicket } from '../test/jira-collect.ts';
import { CLOSED_AT, REOPENED_AT, merged } from '../test/linear-close.ts';
import { githubData, outcomeContext } from '../test/outcome.ts';

const ctx = outcomeContext();

const NO_DONE = everyWay(OPEN_STATUSES);
const T3 = '2026-03-06T10:00:00Z';
const BEFORE_MERGE = '2026-03-02T12:00:00Z';
const CLOSED_BY_HAND = '2026-03-05T12:00:00Z';

function inReview(number: number) {
  return jiraTicket(number, { status: 'In Review' });
}

describe('closing Jira tickets after the merge', () => {
  it('moves a ticket whose pull request is merged through the first transition to a done status', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([inReview(12)]);
    const { result, calls } = await collectClosing(ctx, data);
    expect(result.failures).toEqual([]);
    expect(result.ticketCloseFailures).toEqual([]);
    expect(statusOf(data, 'ABC-12')).toBe('Done');
    expect(closeCalls(calls)).toEqual(['read ABC-12', 'move ABC-12']);
    const read = calls.find(isRead('ABC-12'));
    expect(read?.query).toEqual({ fields: 'status', expand: 'transitions' });
    expect(calls.at(-1)?.body).toEqual({ transition: { id: '71' } });
    expect(await unclosedOf(ctx)).toEqual([]);
  });

  it('moves the ticket to tracker.done when it is set', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')], { done: 'Closed' });
    const data = closeSite([inReview(12)]);
    const { result } = await collectClosing(ctx, data);
    expect(result.ticketCloseFailures).toEqual([]);
    expect(statusOf(data, 'ABC-12')).toBe('Closed');
  });

  it('keeps a ticket open and lists it when tracker.done is set and only another done status is reachable', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')], { done: 'Closed' });
    const data = closeSite([inReview(12)], {
      ...NO_DONE,
      'In Review': [{ id: '71', name: 'Done', to: 'Done' }],
    });
    const { result, calls } = await collectClosing(ctx, data);
    expect(result.ticketCloseFailures).toEqual([]);
    expect(closeCalls(calls)).toEqual(['read ABC-12']);
    expect(statusOf(data, 'ABC-12')).toBe('In Review');
    expect(await unclosedOf(ctx)).toEqual(['ABC-12']);
  });

  it('lists a ticket no transition closes, then closes it once the workflow offers one', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([inReview(12)], NO_DONE);
    const first = await collectClosing(ctx, data);
    expect(first.result.ticketCloseFailures).toEqual([]);
    expect(statusOf(data, 'ABC-12')).toBe('In Review');
    expect(await unclosedOf(ctx)).toEqual(['ABC-12']);

    const again = await collectClosing(ctx, data, { at: T3 });
    expect(closeCalls(again.calls)).toEqual(['read ABC-12']);
    expect(await unclosedOf(ctx)).toEqual(['ABC-12']);

    data.projects = closeSite([], everyWay(STATUS_NAMES)).projects;
    const fixed = await collectClosing(ctx, data, { at: T3 });
    expect(closeCalls(fixed.calls)).toEqual(['read ABC-12', 'move ABC-12']);
    expect(statusOf(data, 'ABC-12')).toBe('Done');
    expect(await unclosedOf(ctx)).toEqual([]);
  });

  it('skips a ticket already in a done category', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([inReview(12)]);
    const { result, calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-12'), () => {
          const ticket = data.tickets?.find(({ key }) => key === 'ABC-12');
          if (ticket !== undefined) ticket.status = 'Closed';
        }),
    });
    expect(result.ticketCloseFailures).toEqual([]);
    expect(closeCalls(calls)).toEqual(['read ABC-12']);
    expect(statusOf(data, 'ABC-12')).toBe('Closed');
  });

  it('skips a ticket already in the target status, whatever its category', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')], { done: 'Blocked' });
    const data = closeSite([inReview(12)]);
    const { calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-12'), () => {
          const ticket = data.tickets?.find(({ key }) => key === 'ABC-12');
          if (ticket !== undefined) ticket.status = 'Blocked';
        }),
    });
    expect(closeCalls(calls)).toEqual(['read ABC-12']);
    expect(statusOf(data, 'ABC-12')).toBe('Blocked');
  });

  it('skips a ticket Jira answers under another key, and does not list it', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([inReview(12)], NO_DONE);
    const { result, calls } = await collectClosing(ctx, data, {
      transport: (inner) =>
        answering(inner, isRead('ABC-12'), () => {
          const ticket = data.tickets?.find(({ key }) => key === 'ABC-12');
          if (ticket === undefined) return;
          ticket.key = 'OPS-12';
          ticket.project = 'OPS';
          ticket.formerKeys = ['ABC-12'];
        }),
    });
    expect(result.ticketCloseFailures).toEqual([]);
    expect(closeCalls(calls)).toEqual(['read ABC-12']);
    expect(statusOf(data, 'OPS-12')).toBe('In Review');
    expect(await unclosedOf(ctx)).toEqual([]);
  });

  it('leaves a ticket reopened after the merge alone', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([
      jiraTicket(12, {
        status: 'In Review',
        updated: REOPENED_AT,
        changelog: [
          change('1', CLOSED_AT, 'In Review', 'Done'),
          change('2', REOPENED_AT, 'Done', 'In Review'),
        ],
      }),
    ]);
    const { calls } = await collectClosing(ctx, data);
    expect(closeCalls(calls)).toEqual([]);
    expect(statusOf(data, 'ABC-12')).toBe('In Review');
  });

  it('tries listed tickets after all the others, so 20 newer merges go first', async () => {
    const root = await jiraWith(ctx, []);
    const numbers = Array.from({ length: 21 }, (_, index) => index + 1);
    const data = closeSite(numbers.map(inReview));
    await collectClosing(ctx, data, { at: BEFORE_MERGE });
    await setUnclosed(ctx, ['ABC-21']);
    const later = '2026-03-04T10:00:00Z';
    await writeFakeGitHostData(root, {
      ...githubData(
        [],
        numbers.map((number) =>
          number === 21
            ? merged(121, 'ABC-21', { mergedAt: later, updatedAt: later })
            : merged(100 + number, `ABC-${String(number)}`),
        ),
      ),
      remoteFactory: jiraFactory(),
    });
    const { calls } = await collectClosing(ctx, data, { at: T3 });
    const reads = closeCalls(calls).filter((call) => call.startsWith('read'));
    expect(reads).toEqual(
      numbers
        .filter((number) => number !== 21)
        .reverse()
        .map((number) => `read ABC-${String(number)}`),
    );
    expect(closeCalls(calls)).toHaveLength(40);
    expect(statusOf(data, 'ABC-21')).toBe('In Review');
    expect(statusOf(data, 'ABC-20')).toBe('Done');
    expect(await unclosedOf(ctx)).toEqual(['ABC-21']);
  });

  it('keeps listed tickets beyond the 20 on the list, and leaves out new ones', async () => {
    const numbers = Array.from({ length: 22 }, (_, index) => index + 1);
    await jiraWith(
      ctx,
      numbers.map((number) => merged(100 + number, `ABC-${String(number)}`)),
    );
    const data = closeSite(numbers.map(inReview), NO_DONE);
    const first = await collectClosing(ctx, data);
    expect(closeCalls(first.calls)).toHaveLength(20);
    const firstList = numbers.filter((number) => number > 2);
    expect(await unclosedOf(ctx)).toEqual(
      firstList.map((number) => `ABC-${String(number)}`),
    );

    const second = await collectClosing(ctx, data, { at: T3 });
    expect(closeCalls(second.calls).slice(0, 2)).toEqual([
      'read ABC-2',
      'read ABC-1',
    ]);
    expect(await unclosedOf(ctx)).toEqual(
      numbers.map((number) => `ABC-${String(number)}`),
    );
  });

  it('drops tickets no longer selected from the list', async () => {
    await jiraWith(ctx, [merged(20, 'ABC-12')]);
    const data = closeSite([inReview(12)], NO_DONE);
    await collectClosing(ctx, data);
    expect(await unclosedOf(ctx)).toEqual(['ABC-12']);
    const ticket = data.tickets?.find(({ key }) => key === 'ABC-12');
    if (ticket === undefined) throw new Error('No ticket');
    ticket.status = 'Done';
    ticket.updated = CLOSED_BY_HAND;
    ticket.statusCategoryChanged = CLOSED_BY_HAND;
    ticket.changelog = [change('1', CLOSED_BY_HAND, 'In Review', 'Done')];
    const { calls } = await collectClosing(ctx, data, { at: T3 });
    expect(closeCalls(calls)).toEqual([]);
    expect(await unclosedOf(ctx)).toEqual([]);
  });
});
