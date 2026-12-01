import { describe, expect, it } from 'vitest';
import { runIn } from './test/fake-context.ts';
import { type Reply, closedOrigin } from './test/fake-server.ts';
import {
  BEAT,
  OK,
  WARNING,
  beats,
  connected,
  entry,
  heartbeats,
  runnerTest,
  saveServers,
} from './test/runner-fixtures.ts';

const t = runnerTest();

describe('factorydeck runner start: refusals', () => {
  it.each([
    [
      { status: 401, body: { error: 'Run factorydeck login' } },
      'Run factorydeck login %o',
    ],
    [
      { status: 409, body: { error: 'This runner was restarted elsewhere' } },
      'This runner was restarted elsewhere',
    ],
    [
      {
        status: 400,
        body: {
          error: 'Slots must be a whole number from 1 to 16',
          field: 'slots',
        },
      },
      'Slots must be a whole number from 1 to 16',
    ],
    [{ status: 404 }, '%o does not accept runners. Update the instance.'],
    [{ status: 409 }, 'Unexpected answer from %o (HTTP 409).'],
    [
      { status: 409, body: { error: '' } },
      'Unexpected answer from %o (HTTP 409).',
    ],
    [
      { status: 400, body: { error: '   ' } },
      'Unexpected answer from %o (HTTP 400).',
    ],
    [
      { status: 400, body: { error: 42 } },
      'Unexpected answer from %o (HTTP 400).',
    ],
    [
      { status: 403, body: { error: 'Forbidden' } },
      'Unexpected answer from %o (HTTP 403).',
    ],
    [{ status: 204 }, 'Unexpected answer from %o (HTTP 204).'],
    [
      { status: 302, headers: { location: '/x' } },
      'Unexpected answer from %o (HTTP 302).',
    ],
  ] as const)('exits 1 at start on %j', async (reply, message) => {
    beats(t, [reply]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [WARNING, message.replace('%o', t.server.origin)],
    });
  });

  it('exits 1 on a 409 after it connected', async () => {
    beats(t, [
      OK,
      { status: 409, body: { error: 'This runner was restarted elsewhere' } },
    ]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 1,
      stdout: connected(t.server.origin),
      stderr: [WARNING, 'This runner was restarted elsewhere'],
    });
  });

  it('exits 1 on a 401 after an outage', async () => {
    beats(t, [
      OK,
      { status: 502 },
      { status: 401, body: { error: 'Run factorydeck login' } },
    ]);
    const ran = await runIn(t.context, ['runner', 'start']);
    expect(ran.code).toBe(1);
    expect(ran.stderr.at(-1)).toBe(`Run factorydeck login ${t.server.origin}`);
  });
});

describe('factorydeck runner start: outages', () => {
  it('backs off 5, 10, 20, 40 then 60 seconds, warns once per outage, and starts again from 5', async () => {
    const down: Reply = { status: 500 };
    beats(t, [
      down,
      { status: 408 },
      { status: 429 },
      { status: 503 },
      down,
      down,
      down,
      OK,
      { status: 599 },
      down,
      OK,
    ]);
    const ran = await runIn(t.context, ['runner', 'start']);
    expect(ran).toEqual({
      code: 0,
      stdout: [
        ...connected(t.server.origin),
        'Connected again.',
        'Runner stopped.',
      ],
      stderr: [
        WARNING,
        `Could not reach ${t.server.origin}, retrying.`,
        `Could not reach ${t.server.origin}, retrying.`,
      ],
    });
    expect(t.context.sleeps).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000, 30_000, 5_000,
      10_000, 30_000,
    ]);
    const starts = heartbeats(t).map(
      (beat) => 'start' in (beat.body as object),
    );
    expect(starts).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it('retries a server that does not answer within the timeout', async () => {
    t.context.runnerTimeoutMs = 100;
    let calls = 0;
    t.server.route(BEAT, () => {
      calls += 1;
      if (calls === 1) return 'hang';
      if (calls === 2) return OK;
      t.context.stopRunner?.();
      return 'hang';
    });
    const ran = await runIn(t.context, ['runner', 'start']);
    expect(ran).toEqual({
      code: 0,
      stdout: [...connected(t.server.origin), 'Runner stopped.'],
      stderr: [WARNING, `Could not reach ${t.server.origin}, retrying.`],
    });
    expect(t.context.sleeps).toEqual([5_000, 30_000]);
  });

  it('retries a network error forever without exiting', async () => {
    const origin = await closedOrigin();
    await saveServers(t, { [origin]: entry('fdk_a') });
    t.context.sleep = (ms) => {
      t.context.sleeps.push(ms);
      if (t.context.sleeps.length === 8) t.context.stopRunner?.();
      return Promise.resolve();
    };
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: ['Runner stopped.'],
      stderr: [WARNING, `Could not reach ${origin}, retrying.`],
    });
    expect(t.context.sleeps).toEqual([
      5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000, 60_000,
    ]);
  });
});

describe('factorydeck runner start: stopping', () => {
  it('abandons a heartbeat waiting for its answer and sends nothing more', async () => {
    beats(t, [OK]);
    const ran = await runIn(t.context, ['runner', 'start']);
    expect(ran.stdout.at(-1)).toBe('Runner stopped.');
    expect(heartbeats(t)).toHaveLength(2);
  });

  it('stops while waiting for the next heartbeat', async () => {
    beats(t, [OK, OK, OK]);
    t.context.sleep = (ms, signal) => {
      t.context.sleeps.push(ms);
      t.context.stopRunner?.();
      expect(signal?.aborted).toBe(true);
      return Promise.resolve();
    };
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: [...connected(t.server.origin), 'Runner stopped.'],
      stderr: [WARNING],
    });
    expect(heartbeats(t)).toHaveLength(1);
  });

  it('stops before the first heartbeat', async () => {
    beats(t, [OK]);
    t.context.output.err = (line) => {
      t.context.stderr.push(line);
      t.context.stopRunner?.();
    };
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: ['Runner stopped.'],
      stderr: [WARNING],
    });
    expect(heartbeats(t)).toEqual([]);
  });

  it.each([
    ['with a login', {}],
    ['without a login', { servers: {} }],
  ])(
    'stops on a signal that came while credentials.json was read, %s',
    async (_, change) => {
      if ('servers' in change) await saveServers(t, change.servers);
      beats(t, [OK]);
      t.context.onStop = (stop) => {
        t.context.stopRunner = stop;
        stop();
      };
      expect(await runIn(t.context, ['runner', 'start'])).toEqual({
        code: 0,
        stdout: ['Runner stopped.'],
        stderr: [],
      });
      expect(heartbeats(t)).toEqual([]);
    },
  );
});
