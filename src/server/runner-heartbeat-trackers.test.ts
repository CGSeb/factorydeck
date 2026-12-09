import { describe, expect, it } from 'vitest';
import { runner } from '../db/schema.ts';
import {
  BEAT,
  LATER_BEAT,
  RESTARTED,
  answer,
  heartbeatTest,
} from '../test/runner-heartbeat.ts';

const t = heartbeatTest();
const REFUSED = {
  error: 'Trackers must be a list of tracker names',
  field: 'trackers',
};

async function storedTrackers(): Promise<string[][]> {
  const rows = await t.h.db.select({ trackers: runner.trackers }).from(runner);
  return rows.map((row) => row.trackers);
}

describe('the trackers of a heartbeat', () => {
  it('stores none when the heartbeat has no trackers', async () => {
    const token = await t.connect(t.cookie);
    expect((await t.beat(token, BEAT)).status).toBe(200);
    expect(await storedTrackers()).toEqual([[]]);
  });

  it('stores the jira and linear of a runner with Jira and Linear variables', async () => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, {
      ...BEAT,
      trackers: ['jira', 'linear'],
    });
    expect(response.status).toBe(200);
    expect(await storedTrackers()).toEqual([['jira', 'linear']]);
  });

  it('trims, lower-cases, keeps once and sorts the names, an unknown one included', async () => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, {
      ...BEAT,
      trackers: [' Linear ', 'jira', 'linear', 'a'.repeat(20)],
    });
    expect(response.status).toBe(200);
    expect(await storedTrackers()).toEqual([
      ['a'.repeat(20), 'jira', 'linear'],
    ]);
  });

  it('accepts 10 names', async () => {
    const token = await t.connect(t.cookie);
    const names = Array.from({ length: 10 }, (_, index) =>
      'abcdefghij'.slice(0, index + 1),
    );
    expect((await t.beat(token, { ...BEAT, trackers: names })).status).toBe(
      200,
    );
    expect(await storedTrackers()).toEqual([names]);
  });

  it.each([
    ['null', null],
    ['text', 'linear'],
    ['an object', { linear: true }],
    ['a number in the list', [1]],
    ['an empty name', ['  ']],
    ['a digit', ['linear2']],
    ['a dash', ['my-tracker']],
    ['21 letters', ['a'.repeat(21)]],
    ['11 names', Array.from({ length: 11 }, () => 'linear')],
  ])('refuses %s and stores nothing', async (_name, trackers) => {
    const token = await t.connect(t.cookie);
    const response = await t.beat(token, { ...BEAT, trackers });
    expect(await answer(response)).toEqual({ status: 400, body: REFUSED });
    expect(await storedTrackers()).toEqual([]);
  });

  it('checks the trackers after the labels and before the slots', async () => {
    const token = await t.connect(t.cookie);
    const labels = await t.beat(token, {
      ...BEAT,
      labels: ['-x'],
      trackers: [1],
    });
    expect(((await labels.json()) as { field: string }).field).toBe('labels');
    const slots = await t.beat(token, { ...BEAT, trackers: [1], slots: 0 });
    expect(await answer(slots)).toEqual({ status: 400, body: REFUSED });
  });

  it('writes the trackers of a later heartbeat and of a restarted runner', async () => {
    const token = await t.connect(t.cookie);
    await t.beat(token, { ...BEAT, trackers: ['linear'] });
    expect(await storedTrackers()).toEqual([['linear']]);
    await t.beat(token, LATER_BEAT);
    expect(await storedTrackers()).toEqual([[]]);
    await t.beat(token, { ...LATER_BEAT, trackers: ['linear'] });
    expect(await storedTrackers()).toEqual([['linear']]);
    const restarted = await t.beat(token, {
      ...BEAT,
      instance: RESTARTED,
      trackers: [],
    });
    expect(restarted.status).toBe(200);
    expect(await storedTrackers()).toEqual([[]]);
  });
});
