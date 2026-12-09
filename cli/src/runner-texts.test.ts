import { describe, expect, it } from 'vitest';
import {
  EventQueue,
  MAX_BATCH_BYTES,
  MAX_BATCH_EVENTS,
} from './runner/event-queue.ts';
import { cut, duration, sendable, useSecretValues } from './runner/texts.ts';

const TIME = '2026-01-02T03:04:05.000Z';

describe('runner texts', () => {
  it('cuts a text with an ellipsis within its length, never splitting a surrogate pair', () => {
    expect(cut('abcdef', 6)).toBe('abcdef');
    expect(cut('abcdefg', 6)).toBe('abcde…');
    expect(cut('abcd😀efg', 6)).toBe('abcd…');
    expect(cut('abcd😀efg', 6).length).toBeLessThanOrEqual(6);
  });

  it('masks secrets, removes NUL characters, then cuts', () => {
    expect(sendable('a\0b', 10)).toBe('ab');
    const masked = sendable(
      'export GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789',
      4000,
    );
    expect(masked).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789');
    expect(sendable('x'.repeat(5000), 4000)).toHaveLength(4000);
  });

  it('masks the exact values of the secret variables set at start, from 8 characters', () => {
    useSecretValues({
      FACTORYDECK_RUNNER_TOKEN: ' runner-value-1 ',
      GH_TOKEN: 'plainvalue2',
      GITLAB_TOKEN: 'glvalue3x',
      CLAUDE_CODE_OAUTH_TOKEN: 'claude-value-4',
      ANTHROPIC_API_KEY: 'anthropic-5',
      OPENAI_API_KEY: 'openai-value-6',
      LINEAR_API_KEY: ' lin_api_value-8 ',
      JIRA_API_TOKEN: ' atlassian-value-9 ',
      JIRA_EMAIL: 'bot@example.test',
      OTHER_VALUE: 'not-a-secret-7',
      SHORT: 'short',
    });
    try {
      expect(
        sendable(
          'runner-value-1 plainvalue2 glvalue3x claude-value-4 anthropic-5 openai-value-6 lin_api_value-8 atlassian-value-9 bot@example.test not-a-secret-7',
          4000,
        ),
      ).toBe(
        '[secret] [secret] [secret] [secret] [secret] [secret] [secret] [secret] bot@example.test not-a-secret-7',
      );
      useSecretValues({ GH_TOKEN: 'seven77', OPENAI_API_KEY: '' });
      expect(sendable('seven77', 4000)).toBe('seven77');
    } finally {
      useSecretValues({});
    }
  });

  it.each([
    [0, '0 s'],
    [12_999, '12 s'],
    [4 * 60_000, '4 min'],
    [80 * 60_000, '1 h 20 min'],
    [65 * 60_000, '1 h 05 min'],
    [51 * 3_600_000, '2 d 3 h'],
  ])('reads %i ms as %s', (ms, text) => {
    expect(duration(ms)).toBe(text);
  });
});

function queueOf(count: number, message = 'm'): EventQueue {
  const queue = new EventQueue();
  for (let index = 0; index < count; index += 1) {
    queue.add({ kind: 'text', message }, TIME);
  }
  return queue;
}

describe('the events waiting to be sent', () => {
  it('sends at most 128 events per request', () => {
    const queue = queueOf(130);
    const first = queue.batch() ?? [];
    expect(first).toHaveLength(MAX_BATCH_EVENTS);
    expect(first[0]?.sequence).toBe(1);
    queue.acknowledged();
    expect(queue.batch()?.map((event) => event.sequence)).toEqual([129, 130]);
  });

  it('sends at most 400 KB of JSON per request', () => {
    const queue = queueOf(120, '"'.repeat(4000));
    const batch = queue.batch() ?? [];
    const bytes = Buffer.byteLength(JSON.stringify({ events: batch }));
    expect(bytes).toBeLessThanOrEqual(MAX_BATCH_BYTES);
    expect(batch.length).toBeLessThan(120);
    expect(
      Buffer.byteLength(
        JSON.stringify({ events: [...batch, { ...batch[0], sequence: 999 }] }),
      ),
    ).toBeGreaterThan(MAX_BATCH_BYTES);
  });

  it('sends a batch unchanged until it is acknowledged', () => {
    const queue = queueOf(2);
    const batch = queue.batch();
    queue.add({ kind: 'text', message: 'later' }, TIME);
    expect(queue.batch()).toBe(batch);
    queue.acknowledged();
    expect(queue.batch()).toEqual([
      { sequence: 3, time: TIME, kind: 'text', message: 'later' },
    ]);
  });

  it('numbers the next batch from the last acknowledged sequence after a refused one', () => {
    const queue = queueOf(2);
    queue.batch();
    queue.acknowledged();
    queue.add({ kind: 'text', message: 'refused' }, TIME);
    expect(queue.batch()?.[0]?.sequence).toBe(3);
    queue.refused();
    queue.add({ kind: 'text', message: 'next' }, TIME);
    expect(queue.batch()).toEqual([
      { sequence: 3, time: TIME, kind: 'text', message: 'next' },
    ]);
  });

  it('keeps at most 5 MB waiting, drops the oldest and says how many were lost', () => {
    const queue = queueOf(1, 'in flight');
    const inFlight = queue.batch();
    const big = 'b'.repeat(4000);
    for (let index = 0; index < 1320; index += 1) {
      queue.add(
        {
          kind: 'text',
          message: `${String(index).padStart(4, '0')}${big.slice(4)}`,
        },
        TIME,
      );
    }
    expect(queue.batch()).toBe(inFlight);
    queue.acknowledged();
    const next = queue.batch() ?? [];
    expect(next[0]).toEqual({
      sequence: 2,
      time: TIME,
      kind: 'notice',
      message: '10 events were lost while the instance did not answer.',
    });
    expect(next[1]?.message.slice(0, 4)).toBe('0010');
  });
});
