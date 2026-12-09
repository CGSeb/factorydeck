import { describe, expect, it } from 'vitest';
import type { JiraClock } from './jira.ts';
import { adfFromText } from './jira-adf.ts';
import {
  BULK,
  COMMENTS,
  CREDENTIALS,
  SITE,
  TRANSITIONS,
  host,
  ok,
} from '../test/jira-ticket-host.ts';

describe('posting on a Jira ticket', () => {
  it('sends the text as an ADF comment and gives the url of the answer', async () => {
    const { calls, host: jira } = host([
      ok({ id: '10042', created: '2026-11-30T09:15:00.000+0000' }, 201),
    ]);
    expect(await jira.post('CSV.\n\n— Ada on FactoryDeck')).toEqual({
      ok: true,
      value: `${SITE}/browse/ABC-45?focusedCommentId=10042`,
    });
    expect(calls).toEqual([
      {
        ...CREDENTIALS,
        method: 'POST',
        path: COMMENTS,
        body: { body: adfFromText('CSV.\n\n— Ada on FactoryDeck') },
      },
    ]);
  });

  it('treats an answer without a numeric id as unreadable', async () => {
    for (const body of [{}, { id: 10042 }, { id: 'c-1' }, { id: '' }]) {
      expect(await host([ok(body, 201)]).host.post('Blue.')).toEqual({
        ok: false,
        error: 'Jira did not answer.',
      });
    }
  });

  it('gives up after 30 seconds', async () => {
    const limits: number[] = [];
    const clock: JiraClock = (ms) => {
      limits.push(ms);
      return { elapsed: Promise.resolve(), clear: () => undefined };
    };
    expect(await host(['hang'], clock).host.post('Blue.')).toEqual({
      ok: false,
      error: 'Jira did not answer.',
    });
    expect(limits).toEqual([30_000]);
  });
});

describe('moving a Jira ticket', () => {
  const status = (name: string, key = 'ABC-45') =>
    ok({ issues: [{ id: '1', key, fields: { status: { name } } }] });

  it('reads the status, picks the first transition to the status and sends it', async () => {
    const limits: number[] = [];
    const clock: JiraClock = (ms) => {
      limits.push(ms);
      return { elapsed: new Promise(() => undefined), clear: () => undefined };
    };
    const { calls, host: jira } = host(
      [
        status('Needs spec'),
        ok({
          transitions: [
            { id: '11', name: 'Start', to: { id: '3', name: 'In Progress' } },
            { id: '21', name: 'Ready', to: { id: '2', name: 'Ready' } },
            { id: '31', name: 'Again', to: { id: '2', name: 'Ready' } },
          ],
        }),
        ok(undefined, 204),
      ],
      clock,
    );
    expect(await jira.moveLabels('Ignored', 'Ready')).toEqual({
      ok: true,
      value: null,
    });
    expect(calls.map(({ method, path, body }) => [method, path, body])).toEqual(
      [
        ['POST', BULK, { issueIdsOrKeys: ['ABC-45'], fields: ['status'] }],
        ['GET', TRANSITIONS, undefined],
        ['POST', TRANSITIONS, { transition: { id: '21' } }],
      ],
    );
    expect(limits).toEqual([30_000, 30_000, 30_000]);
  });

  it('gives up after 30 seconds on each of the three requests', async () => {
    const transitions = ok({
      transitions: [{ id: '21', name: 'Ready', to: { name: 'Ready' } }],
    });
    for (const replies of [
      ['hang' as const],
      [status('Needs spec'), 'hang' as const],
      [status('Needs spec'), transitions, 'hang' as const],
    ]) {
      const limits: number[] = [];
      const clock: JiraClock = (ms) => {
        limits.push(ms);
        return {
          elapsed:
            limits.length === replies.length
              ? Promise.resolve()
              : new Promise(() => undefined),
          clear: () => undefined,
        };
      };
      const { calls, host: jira } = host([...replies], clock);
      expect(await jira.moveLabels('Needs spec', 'Ready')).toEqual({
        ok: false,
        error: 'Jira did not answer.',
      });
      expect(calls).toHaveLength(replies.length);
      expect(limits).toEqual(replies.map(() => 30_000));
    }
  });

  it('sends nothing more when the ticket already has the status', async () => {
    const { calls, host: jira } = host([status('Ready')]);
    expect(await jira.moveLabels('Needs spec', 'Ready')).toEqual({
      ok: true,
      value: null,
    });
    expect(calls).toHaveLength(1);
  });

  it('compares status names exactly', async () => {
    const { host: jira } = host([
      status('ready'),
      ok({ transitions: [{ id: '1', name: 'x', to: { name: 'ready ' } }] }),
    ]);
    expect(await jira.moveLabels('Needs spec', 'Ready')).toEqual({
      ok: false,
      error: 'No Jira transition moves ABC-45 to Ready.',
    });
  });

  it('fails when the status read holds no ticket of the key', async () => {
    for (const reply of [status('Ready', 'ABC-46'), ok({ issues: [] })]) {
      const { calls, host: jira } = host([reply]);
      expect(await jira.moveLabels('Needs spec', 'Ready')).toEqual({
        ok: false,
        error: 'Jira has no ticket ABC-45.',
      });
      expect(calls).toHaveLength(1);
    }
  });

  it('treats an unreadable status read or transition list as no answer', async () => {
    expect(
      await host([ok({ issues: 'none' })]).host.moveLabels('a', 'Ready'),
    ).toEqual({ ok: false, error: 'Jira did not answer.' });
    expect(
      await host([status('Needs spec'), ok({})]).host.moveLabels('a', 'Ready'),
    ).toEqual({ ok: false, error: 'Jira did not answer.' });
    expect(
      await host([
        status('Needs spec'),
        ok({ transitions: [{ name: 'x', to: { name: 'Ready' } }] }),
      ]).host.moveLabels('a', 'Ready'),
    ).toEqual({ ok: false, error: 'Jira did not answer.' });
  });
});
