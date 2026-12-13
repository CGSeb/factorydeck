import { describe, expect, it } from 'vitest';
import {
  FIRST_RUN,
  MINUTE,
  SECOND_RUN,
  issue,
  merged,
  mergedSaves,
  ticket,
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
import { addWebhook, deliveriesOf, later } from '../test/webhooks.ts';

const t = mergedSaves();

describe('the waiting event of a collection, its window and its webhooks', () => {
  it('sends nothing for a reason that started before the window', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [questioned(later(-MINUTE, FIRST_RUN))],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('counts a reason that started exactly at the start of the window', async () => {
    await subscribed(t);

    await t.save({ startedAt: SECOND_RUN, issues: [questioned(FIRST_RUN)] });

    expect(await t.keys()).toEqual([
      `waiting:12:spec-question:${FIRST_RUN.toISOString()}`,
    ]);
  });

  it('queues nothing on a full read', async () => {
    await addWebhook(t.db(), t.projectId(), { events: ['waiting'] });

    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [questioned()],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('sends the refusal reasons only to webhooks without merge-refused', async () => {
    const both = await addWebhook(t.db(), t.projectId(), {
      events: ['merge-refused', 'waiting'],
    });
    const waitingOnly = await addWebhook(t.db(), t.projectId(), {
      events: ['waiting'],
    });
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        waiting(
          12,
          [NEEDS_SPEC, BLOCKED],
          [change(BLOCKED, AT), change(NEEDS_SPEC, AT)],
        ),
        waiting(13, [], []),
      ],
      requests: [
        open(34, ['12'], [report(AT)]),
        open(35, ['13'], [report(AT, { score: 90, gatesPassed: false })]),
      ],
    });

    const keysOf = async (id: number): Promise<string[]> =>
      (await deliveriesOf(t.db(), id)).map(
        (row) =>
          `${row.event} ${row.eventKey.split(':').slice(0, 3).join(':')}`,
      );
    expect(await keysOf(both)).toEqual([
      'merge-refused merge-refused:34:2026-03-12T11',
      'merge-refused merge-refused:35:2026-03-12T11',
      'waiting waiting:12:blocked',
      'waiting waiting:12:spec-question',
    ]);
    expect(await keysOf(waitingOnly)).toEqual([
      'waiting waiting:12:blocked',
      'waiting waiting:12:spec-question',
      'waiting waiting:12:below-threshold',
      'waiting waiting:13:gates-failed',
    ]);
  });

  it('queues merged, merge-refused, then the reasons by time and reference', async () => {
    await addWebhook(t.db(), t.projectId(), {
      events: ['merged', 'merge-refused', 'waiting'],
    });
    await t.firstRead();
    const early = later(-MINUTE, AT);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        issue(11),
        waiting(13, [NEEDS_SPEC], [change(NEEDS_SPEC, AT)]),
        waiting(12, [NEEDS_SPEC], [change(NEEDS_SPEC, AT)]),
        waiting(14, [BLOCKED], [change(BLOCKED, AT)]),
        waiting(15, [NEEDS_SPEC], [change(NEEDS_SPEC, early)]),
      ],
      requests: [merged(30, AT, ['11']), open(31, ['11'], [report(AT)])],
    });

    expect(
      (await t.keys()).map((key) => key.split(':').slice(0, 3).join(':')),
    ).toEqual([
      'waiting:15:spec-question',
      'merged:30:2026-03-12T11',
      'merge-refused:31:2026-03-12T11',
      'waiting:14:blocked',
      'waiting:12:spec-question',
      'waiting:13:spec-question',
    ]);
  });

  it('links a bug to its bug page', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [waiting(12, ['bug', NEEDS_SPEC], [change(NEEDS_SPEC, AT)])],
    });

    expect((await t.messages())[0]?.links).toEqual([
      { label: 'Answer', path: '/bugs/12?project=shop#questions' },
    ]);
  });

  it('keys a tracker issue by its stored reference', async () => {
    await subscribed(t);

    await t.save({
      startedAt: SECOND_RUN,
      issues: [
        {
          ...ticket('ENG-7'),
          state: 'open',
          labels: [{ name: NEEDS_SPEC, color: null }],
          labelEvents: [change(NEEDS_SPEC, AT)],
        },
      ],
    });

    const [delivery] = await deliveriesOf(t.db());
    expect(delivery?.eventKey).toBe(
      `waiting:ENG-7:spec-question:${AT.toISOString()}`,
    );
    expect(delivery?.message.title).toBe(
      'Waiting for a person · ENG-7 Ticket ENG-7',
    );
  });

  it('is not sent to a webhook without the event', async () => {
    await subscribed(t, ['merged', 'merge-refused']);

    await t.save({ startedAt: SECOND_RUN, issues: [questioned()] });

    expect(await t.keys()).toEqual([]);
  });
});
