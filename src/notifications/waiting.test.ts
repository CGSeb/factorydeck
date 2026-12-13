import { describe, expect, it } from 'vitest';
import type { CollectedIssue, LabelEvent } from '../git-host/types.ts';
import {
  MINUTE,
  SECOND_RUN,
  THIRD_RUN,
  mergedSaves,
} from '../test/merged-saves.ts';
import {
  AT,
  BLOCKED,
  NEEDS_SPEC,
  change,
  open,
  questioned,
  report,
  subscribed,
  waiting,
} from '../test/waiting-saves.ts';
import { deliveriesOf, later } from '../test/webhooks.ts';

const t = mergedSaves();

describe('the waiting event of a collection', () => {
  it('names the issue, the reason, and links to answer it', async () => {
    await subscribed(t);

    await t.save({ startedAt: SECOND_RUN, issues: [questioned()] });

    expect(await deliveriesOf(t.db())).toMatchObject([
      {
        event: 'waiting',
        eventKey: `waiting:12:spec-question:${AT.toISOString()}`,
        message: {
          title: 'Waiting for a person · #12 Issue 12',
          lines: ['Spec question'],
          links: [
            {
              label: 'Answer',
              path: '/features/12?project=shop#questions',
            },
          ],
          data: {
            issue: { reference: '12', title: 'Issue 12' },
            reason: 'spec-question',
            since: AT.toISOString(),
            score: null,
          },
        },
      },
    ]);
  });

  it('queues a reason once over two collections that both see it', async () => {
    await subscribed(t);
    const since = later(-5 * MINUTE, SECOND_RUN);

    await t.save({ startedAt: SECOND_RUN, issues: [questioned(since)] });
    await t.save({ startedAt: THIRD_RUN });

    expect(await t.keys()).toEqual([
      `waiting:12:spec-question:${since.toISOString()}`,
    ]);
  });

  it('sends one message per reason of one issue, in the order of Your move', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        waiting(
          12,
          [NEEDS_SPEC, BLOCKED],
          [change(BLOCKED, AT), change(NEEDS_SPEC, AT)],
        ),
      ],
    });

    const messages = await t.messages();
    expect(messages.map((message) => [message.lines, message.links])).toEqual([
      [
        ['Blocked: remove the label to resume'],
        [{ label: 'Open #12', path: '/features/12?project=shop' }],
      ],
      [
        ['Spec question'],
        [{ label: 'Answer', path: '/features/12?project=shop#questions' }],
      ],
    ]);
    expect(messages.map((message) => message.data['reason'])).toEqual([
      'blocked',
      'spec-question',
    ]);
  });

  it('sends a reason that gains another later, and one that ends and starts again', async () => {
    await subscribed(t);
    const removed = later(MINUTE, SECOND_RUN);
    const again = later(2 * MINUTE, SECOND_RUN);

    await t.save({ startedAt: SECOND_RUN, issues: [questioned()] });
    await t.save({
      startedAt: THIRD_RUN,
      issues: [
        waiting(
          12,
          [NEEDS_SPEC, BLOCKED],
          [
            change(NEEDS_SPEC, AT),
            change(NEEDS_SPEC, removed, false),
            change(NEEDS_SPEC, again),
            change(BLOCKED, later(-MINUTE, THIRD_RUN)),
          ],
        ),
      ],
    });

    expect(await t.keys()).toEqual([
      `waiting:12:spec-question:${AT.toISOString()}`,
      `waiting:12:spec-question:${again.toISOString()}`,
      `waiting:12:blocked:${later(-MINUTE, THIRD_RUN).toISOString()}`,
    ]);
  });

  it('sends nothing more when the blocked label is added again without a removal', async () => {
    await subscribed(t);
    const blocked = (events: LabelEvent[]): CollectedIssue =>
      waiting(12, [BLOCKED], events);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [blocked([change(BLOCKED, AT)])],
    });
    await t.save({
      startedAt: THIRD_RUN,
      issues: [
        blocked([
          change(BLOCKED, AT),
          change(BLOCKED, later(-MINUTE, THIRD_RUN)),
        ]),
      ],
    });

    expect(await t.keys()).toEqual([`waiting:12:blocked:${AT.toISOString()}`]);
  });

  it('sends one message per refused review round, with its score', async () => {
    await subscribed(t);
    const round2 = later(-MINUTE, THIRD_RUN);
    const open12 = waiting(12, [], []);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [open12],
      requests: [open(34, ['12'], [report(AT)])],
    });
    await t.save({
      startedAt: THIRD_RUN,
      requests: [open(34, ['12'], [report(AT), report(round2, { score: 75 })])],
    });

    const messages = await t.messages();
    expect(messages.map((message) => message.lines)).toEqual([
      ['Below threshold (72)'],
      ['Below threshold (75)'],
    ]);
    expect(messages.map((message) => message.data['score'])).toEqual([72, 75]);
    expect(messages[0]?.links).toEqual([
      { label: 'Review', path: '/features/12?project=shop#pull-request' },
    ]);
    expect(await t.keys()).toEqual([
      `waiting:12:below-threshold:${AT.toISOString()}`,
      `waiting:12:below-threshold:${round2.toISOString()}`,
    ]);
  });

  it('names failed gates, and gives below threshold alone for a report with both', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [waiting(12, [], []), waiting(13, [], [])],
      requests: [
        open(34, ['12'], [report(AT, { score: 90, gatesPassed: false })]),
        open(35, ['13'], [report(AT, { gatesPassed: false })]),
      ],
    });

    const messages = await t.messages();
    expect(
      messages.map((message) => [message.lines, message.data['score']]),
    ).toEqual([
      [['Below threshold (72)'], 72],
      [['Gates failed'], null],
    ]);
  });

  it('sends nothing for a reason seen only between two collections', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        waiting(
          12,
          [],
          [
            change(NEEDS_SPEC, AT),
            change(NEEDS_SPEC, later(5 * MINUTE, AT), false),
          ],
        ),
      ],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('sends nothing for a reason with no start time', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [waiting(12, [NEEDS_SPEC], []), waiting(13, [BLOCKED], [])],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('sends nothing for a closed issue', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        waiting(12, [NEEDS_SPEC], [change(NEEDS_SPEC, AT)], {
          state: 'closed',
          closedAt: later(MINUTE, AT).toISOString(),
        }),
      ],
    });

    expect(await t.keys()).toEqual([]);
  });
});
