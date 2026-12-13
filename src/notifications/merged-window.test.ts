import { describe, expect, it } from 'vitest';
import { project } from '../db/schema.ts';
import { saveFailure } from '../git-host/failure-store.ts';
import {
  DAY,
  FIRST_RUN,
  HOUR,
  MINUTE,
  REMOTE,
  SECOND_RUN,
  THIRD_RUN,
  issue,
  merged,
  mergedSaves,
} from '../test/merged-saves.ts';
import { addWebhook, deliveriesOf, later } from '../test/webhooks.ts';

const t = mergedSaves();

describe('the window of the merged facts a collection queues', () => {
  it('queues nothing on a full read and sets notify_since to the start of the run', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.save({
      startedAt: FIRST_RUN,
      replace: true,
      issues: [issue(12)],
      requests: [merged(34, later(-MINUTE, FIRST_RUN), ['12'])],
    });

    expect(await t.keys()).toEqual([]);
    expect(await t.notifySince()).toEqual(FIRST_RUN);
  });

  it('treats a project without notify_since as a full read', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    await t.db().update(project).set({ notifySince: null });

    await t.save({
      startedAt: SECOND_RUN,
      requests: [merged(34, later(MINUTE, FIRST_RUN), ['12'])],
    });

    expect(await t.keys()).toEqual([]);
    expect(await t.notifySince()).toEqual(SECOND_RUN);
  });

  it('queues a merge once over two collections that both see it', async () => {
    const hook = await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    const mergedAt = later(-5 * MINUTE, SECOND_RUN);
    const request = merged(34, mergedAt, ['12']);

    await t.save({ startedAt: SECOND_RUN, requests: [request] });
    await t.save({ startedAt: THIRD_RUN, requests: [request] });

    expect(await deliveriesOf(t.db())).toMatchObject([
      {
        webhookId: hook,
        event: 'merged',
        eventKey: `merged:34:${mergedAt.toISOString()}`,
        createdAt: later(MINUTE, SECOND_RUN),
      },
    ]);
  });

  it('skips a merge before the previous run, beyond the 10-minute margin', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    await t.save({ startedAt: SECOND_RUN });

    await t.save({
      startedAt: THIRD_RUN,
      requests: [
        merged(34, later(-10 * MINUTE - 1, SECOND_RUN), ['12']),
        merged(35, later(-10 * MINUTE, SECOND_RUN), ['12']),
      ],
    });

    expect(await t.keys()).toEqual([
      `merged:35:${later(-10 * MINUTE, SECOND_RUN).toISOString()}`,
    ]);
  });

  it('skips a merge before notify_since and keeps one exactly at it', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(34, later(-1, FIRST_RUN), ['12']),
        merged(35, FIRST_RUN, ['12']),
      ],
    });

    expect(await t.keys()).toEqual([`merged:35:${FIRST_RUN.toISOString()}`]);
  });

  it('skips a merge older than 7 days before the save', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    const now = later(10 * DAY, FIRST_RUN);

    await t.save({
      startedAt: later(-MINUTE, now),
      now,
      requests: [
        merged(34, later(-7 * DAY - 1, now), ['12']),
        merged(35, later(-7 * DAY, now), ['12']),
      ],
    });

    expect(await t.keys()).toEqual([
      `merged:35:${later(-7 * DAY, now).toISOString()}`,
    ]);
  });

  it('gives a webhook only the merges at or after its creation', async () => {
    const old = await addWebhook(t.db(), t.projectId());
    const recent = await addWebhook(t.db(), t.projectId(), {
      createdAt: later(30 * MINUTE, FIRST_RUN),
    });
    await t.firstRead();

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(34, later(10 * MINUTE, FIRST_RUN), ['12']),
        merged(35, later(40 * MINUTE, FIRST_RUN), ['12']),
      ],
    });

    const keysOf = async (hook: number) =>
      (await deliveriesOf(t.db(), hook)).map((row) => row.eventKey);
    expect(await keysOf(old)).toEqual([
      `merged:34:${later(10 * MINUTE, FIRST_RUN).toISOString()}`,
      `merged:35:${later(40 * MINUTE, FIRST_RUN).toISOString()}`,
    ]);
    expect(await keysOf(recent)).toEqual([
      `merged:35:${later(40 * MINUTE, FIRST_RUN).toISOString()}`,
    ]);
  });

  it('queues facts oldest first, then by request number', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    const early = later(MINUTE, FIRST_RUN);
    const late = later(2 * MINUTE, FIRST_RUN);

    await t.save({
      startedAt: SECOND_RUN,
      requests: [
        merged(40, late, ['12']),
        merged(36, early, ['12']),
        merged(35, late, ['12']),
      ],
    });

    expect(await t.keys()).toEqual([
      `merged:36:${early.toISOString()}`,
      `merged:35:${late.toISOString()}`,
      `merged:40:${late.toISOString()}`,
    ]);
  });

  it('queues after a failed collection what the next successful one finds, failure leaving the times', async () => {
    await addWebhook(t.db(), t.projectId());
    await t.firstRead();
    await t.save({ startedAt: SECOND_RUN });

    await saveFailure(t.db(), REMOTE, {
      gitHost: 'github',
      error: 'Could not reach the host',
      tokenRemovals: 0,
    });
    expect(await t.syncedFrom()).toEqual(SECOND_RUN);
    expect(await t.notifySince()).toEqual(FIRST_RUN);

    const mergedAt = later(20 * MINUTE, SECOND_RUN);
    await t.save({
      startedAt: later(2 * HOUR, THIRD_RUN),
      requests: [merged(34, mergedAt, ['12'])],
    });

    expect(await t.keys()).toEqual([`merged:34:${mergedAt.toISOString()}`]);
    expect(await t.notifySince()).toEqual(FIRST_RUN);
  });
});
