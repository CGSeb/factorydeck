import { describe, expect, it } from 'vitest';
import type { RequestRecord, SerenityReport } from '../git-host/types.ts';
import {
  FIRST_RUN,
  MINUTE,
  SECOND_RUN,
  THIRD_RUN,
  issue,
  merged,
  mergedSaves,
} from '../test/merged-saves.ts';
import { addWebhook, deliveriesOf, later } from '../test/webhooks.ts';

const t = mergedSaves();
const AT = later(MINUTE, FIRST_RUN);
const URL_34 = 'https://github.com/owner/shop/pull/34';

function report(at: Date, extra: Partial<SerenityReport> = {}): SerenityReport {
  return {
    score: 72,
    threshold: 80,
    rounds: 1,
    gatesPassed: true,
    at: at.toISOString(),
    ...extra,
  };
}

function open(
  number: number,
  closes: string[],
  reports: SerenityReport[],
  extra: Partial<RequestRecord> = {},
): RequestRecord {
  return merged(number, null, closes, {
    state: 'open',
    report: reports.at(-1) ?? null,
    reports,
    reportTexts: reports.map((found) => ({
      at: found.at,
      body: 'Serenity report',
      commentUrl: `${URL_34}#c-${found.at}`,
    })),
    ...extra,
  });
}

async function subscribed(): Promise<void> {
  await addWebhook(t.db(), t.projectId(), {
    events: ['merged', 'merge-refused'],
  });
  await t.firstRead();
}

describe('the merge-refused event of a collection', () => {
  it('names the request, the score, the reasons, the issues it closes and links', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(AT)])],
    });

    expect(await deliveriesOf(t.db())).toMatchObject([
      {
        event: 'merge-refused',
        eventKey: `merge-refused:34:${AT.toISOString()}`,
        message: {
          title: 'Merge refused · Pull request #34 Request 34',
          lines: [
            'Serenity 72/100 (threshold 80) · below threshold',
            'Closes #12 Issue 12',
          ],
          links: [
            {
              label: 'Review #12',
              path: '/features/12?project=shop#pull-request',
            },
            {
              label: 'Open the report',
              url: `${URL_34}#c-${AT.toISOString()}`,
            },
          ],
          data: {
            request: { number: 34, title: 'Request 34', url: URL_34 },
            issues: [{ reference: '12', title: 'Issue 12' }],
            issueCount: 1,
            score: 72,
            threshold: 80,
            reasons: ['below-threshold'],
            reportUrl: `${URL_34}#c-${AT.toISOString()}`,
          },
        },
      },
    ]);
  });

  it('names failed gates, alone or after a score below threshold', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        open(34, ['12'], [report(AT, { score: 90, gatesPassed: false })]),
        open(35, ['12'], [report(AT, { gatesPassed: false })]),
      ],
    });

    const messages = await t.messages();
    expect(messages.map((message) => message.lines[0])).toEqual([
      'Serenity 90/100 (threshold 80) · gates failed',
      'Serenity 72/100 (threshold 80) · below threshold, gates failed',
    ]);
    expect(messages.map((message) => message.data['reasons'])).toEqual([
      ['gates-failed'],
      ['below-threshold', 'gates-failed'],
    ]);
  });

  it('sends nothing for a passing report, even with auto-merge off', async () => {
    await addWebhook(t.db(), t.projectId(), { events: ['merge-refused'] });
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      autoMerge: false,
      requests: [open(34, ['12'], [report(AT, { score: 85 })])],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('sends nothing for a report at or after the merge time, and a refusal before it', async () => {
    await subscribed();
    const mergedAt = later(2 * MINUTE, AT);
    const reports = [
      report(AT),
      report(mergedAt),
      report(later(MINUTE, mergedAt)),
    ];

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(34, mergedAt, ['12'], {
          report: reports.at(-1) ?? null,
          reports,
        }),
      ],
    });

    expect(await t.keys()).toEqual([
      `merge-refused:34:${AT.toISOString()}`,
      `merged:34:${mergedAt.toISOString()}`,
    ]);
  });

  it('sends a refusal of a closed request', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        open(34, ['12'], [report(AT)], {
          state: 'closed',
          closedAt: later(MINUTE, AT).toISOString(),
        }),
      ],
    });

    expect(await t.keys()).toEqual([`merge-refused:34:${AT.toISOString()}`]);
  });

  it('sends one message per refused review round', async () => {
    await subscribed();
    const second = later(5 * MINUTE, AT);

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(AT), report(second, { score: 78 })])],
    });

    expect(await t.keys()).toEqual([
      `merge-refused:34:${AT.toISOString()}`,
      `merge-refused:34:${second.toISOString()}`,
    ]);
  });

  it('makes one fact of two reports at the same time, from the first in comment order', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        open(
          34,
          ['12'],
          [report(AT, { score: 60 }), report(AT, { score: 70 })],
        ),
        open(
          35,
          ['12'],
          [report(AT, { score: 90 }), report(AT, { score: 70 })],
        ),
      ],
    });

    const messages = await t.messages();
    expect(messages.map((message) => message.data['score'])).toEqual([60]);
  });

  it('queues a report once over two collections that both see it', async () => {
    await subscribed();
    const at = later(-5 * MINUTE, SECOND_RUN);
    const request = open(34, ['12'], [report(at)]);

    await t.save({ startedAt: SECOND_RUN, requests: [request] });
    await t.save({ startedAt: THIRD_RUN, requests: [request] });

    expect(await t.keys()).toEqual([`merge-refused:34:${at.toISOString()}`]);
  });

  it('queues nothing on a full read', async () => {
    await addWebhook(t.db(), t.projectId(), { events: ['merge-refused'] });

    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [issue(12)],
      requests: [open(34, ['12'], [report(later(-MINUTE, FIRST_RUN))])],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('sends nothing for a report before the window', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(later(-MINUTE, FIRST_RUN))])],
    });

    expect(await t.keys()).toEqual([]);
  });

  it('counts a report exactly at the start of the window', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(FIRST_RUN)])],
    });

    expect(await t.keys()).toEqual([
      `merge-refused:34:${FIRST_RUN.toISOString()}`,
    ]);
  });

  it('queues the facts of one save by time, merged before merge-refused, then by request number', async () => {
    await subscribed();
    const early = later(-MINUTE, AT);

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        open(36, ['12'], [report(AT)]),
        open(35, ['12'], [report(AT)]),
        merged(37, AT, ['12']),
        open(38, ['12'], [report(early)]),
      ],
    });

    expect(await t.keys()).toEqual([
      `merge-refused:38:${early.toISOString()}`,
      `merged:37:${AT.toISOString()}`,
      `merge-refused:35:${AT.toISOString()}`,
      `merge-refused:36:${AT.toISOString()}`,
    ]);
  });

  it('leaves out the Closes lines and the review link when it closes no collected issue', async () => {
    await subscribed();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        open(34, ['99'], [report(AT)], {
          reportTexts: [{ at: AT.toISOString(), body: 'x', commentUrl: null }],
        }),
      ],
    });

    expect(await t.messages()).toMatchObject([
      {
        lines: ['Serenity 72/100 (threshold 80) · below threshold'],
        links: [],
        data: { issues: [], issueCount: 0, reportUrl: null },
      },
    ]);
  });

  it('links a bug to its bug page', async () => {
    await addWebhook(t.db(), t.projectId(), { events: ['merge-refused'] });
    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [issue(12, { labels: [{ name: 'bug', color: null }] })],
    });

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(AT)])],
    });

    const [message] = await t.messages();
    expect(message?.links[0]).toEqual({
      label: 'Review #12',
      path: '/bugs/12?project=shop#pull-request',
    });
  });

  it('is not sent to a webhook without the event', async () => {
    await addWebhook(t.db(), t.projectId(), { events: ['merged'] });
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [open(34, ['12'], [report(AT)])],
    });

    expect(await t.keys()).toEqual([]);
  });
});
