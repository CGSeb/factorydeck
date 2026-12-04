import { describe, expect, it } from 'vitest';
import { defaultRunnerName } from './runner-token.ts';
import { runIn } from './test/fake-context.ts';
import { startFakeServer } from './test/fake-server.ts';
import {
  OK,
  WARNING,
  beats,
  entry,
  heartbeats,
  runnerTest,
  saveServers,
} from './test/runner-fixtures.ts';

const t = runnerTest();
const TOKEN = 'fdr_runner-token-for-tests-0000000000000000000';

function useToken(extra: Record<string, string> = {}): void {
  t.context.env = {
    ...t.context.env,
    FACTORYDECK_URL: `${t.server.origin}/`,
    FACTORYDECK_RUNNER_TOKEN: TOKEN,
    ...extra,
  };
}

function connectedAs(name: string): string[] {
  return [
    `Runner ${name} connected to ${t.server.origin}`,
    'Agents: none · Slots: 1',
    'Waiting for jobs.',
  ];
}

describe('factorydeck runner start with a runner token', () => {
  it('uses FACTORYDECK_URL and FACTORYDECK_RUNNER_TOKEN without a login, named after the machine', async () => {
    await saveServers(t, {});
    useToken();
    beats(t, [OK]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 0,
      stdout: [...connectedAs('test-laptop'), 'Runner stopped.'],
      stderr: [WARNING],
    });
    expect(heartbeats(t)[0]).toMatchObject({
      authorization: `Bearer ${TOKEN}`,
      runner: 'test-laptop',
    });
  });

  it('uses the token in place of the stored login of that origin, and FACTORYDECK_RUNNER_NAME', async () => {
    useToken({ FACTORYDECK_RUNNER_NAME: '  box-1  ' });
    beats(t, [OK]);
    expect(
      (await runIn(t.context, ['runner', 'start', t.server.origin])).stdout,
    ).toEqual([...connectedAs('box-1'), 'Runner stopped.']);
    expect(heartbeats(t)[0]).toMatchObject({
      authorization: `Bearer ${TOKEN}`,
      runner: 'box-1',
    });
  });

  it('counts a blank FACTORYDECK_RUNNER_NAME as unset', async () => {
    useToken({ FACTORYDECK_RUNNER_NAME: '   ' });
    beats(t, [OK]);
    await runIn(t.context, ['runner', 'start']);
    expect(heartbeats(t)[0]?.runner).toBe('test-laptop');
  });

  it('never sends the token to another origin than FACTORYDECK_URL', async () => {
    const other = await startFakeServer();
    try {
      await saveServers(t, {
        [t.server.origin]: entry('fdk_a'),
        [other.origin]: entry('fdk_other'),
      });
      useToken();
      other.route('POST /api/cli/runner/heartbeat', () => {
        t.context.stopRunner?.();
        return OK;
      });
      other.route('POST /api/cli/runner/claim', () => ({ status: 204 }));
      expect(
        (await runIn(t.context, ['runner', 'start', other.origin])).code,
      ).toBe(0);
      expect(other.received.length).toBeGreaterThan(0);
      for (const received of other.received) {
        expect(received.authorization).toBe('Bearer fdk_other');
        expect(received.runner).toBeUndefined();
      }
      await saveServers(t, {});
      expect(
        await runIn(t.context, ['runner', 'start', 'https://elsewhere.test']),
      ).toEqual({
        code: 1,
        stdout: [],
        stderr: [
          'Not logged in to https://elsewhere.test. Run factorydeck login https://elsewhere.test.',
        ],
      });
    } finally {
      await other.close();
    }
  });

  it('uses FACTORYDECK_URL as the instance with a stored login and no token', async () => {
    await saveServers(t, {
      'https://b.example.test': entry('fdk_b'),
      [t.server.origin]: entry('fdk_a'),
    });
    t.context.env = { ...t.context.env, FACTORYDECK_URL: t.server.origin };
    beats(t, [OK]);
    expect((await runIn(t.context, ['runner', 'start'])).code).toBe(0);
    expect(heartbeats(t)[0]).toMatchObject({
      authorization: 'Bearer fdk_a',
      runner: undefined,
    });
  });

  it('stops without FACTORYDECK_URL', async () => {
    t.context.env = {
      ...t.context.env,
      FACTORYDECK_URL: ' ',
      FACTORYDECK_RUNNER_TOKEN: TOKEN,
    };
    expect(
      await runIn(t.context, ['runner', 'start', t.server.origin]),
    ).toEqual({
      code: 2,
      stdout: [],
      stderr: ['Set FACTORYDECK_URL with FACTORYDECK_RUNNER_TOKEN.'],
    });
    expect(heartbeats(t)).toEqual([]);
  });

  it.each(['has space', 'é', 'a'.repeat(65)])(
    'stops on the invalid FACTORYDECK_RUNNER_NAME %j',
    async (name) => {
      useToken({ FACTORYDECK_RUNNER_NAME: name });
      expect(await runIn(t.context, ['runner', 'start'])).toEqual({
        code: 2,
        stdout: [],
        stderr: [
          'FACTORYDECK_RUNNER_NAME must be 1 to 64 letters, digits, ., _ or -',
        ],
      });
    },
  );

  it('stops on a refused token', async () => {
    useToken();
    beats(t, [{ status: 401, body: { error: 'Run factorydeck login' } }]);
    expect(await runIn(t.context, ['runner', 'start'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [
        WARNING,
        `Runner token refused by ${t.server.origin}: create a new one on the Runners page.`,
      ],
    });
  });
});

describe('the default runner name', () => {
  it('turns every character outside A-Z a-z 0-9 . _ - into - and cuts it to 64', () => {
    expect(defaultRunnerName('My Mac (2).local')).toBe('My-Mac--2-.local');
    expect(defaultRunnerName('été_box')).toBe('-t-_box');
    expect(defaultRunnerName('😀x')).toBe('-x');
    expect(defaultRunnerName('a'.repeat(70))).toBe('a'.repeat(64));
    expect(defaultRunnerName('  ')).toBe('unknown');
  });

  it('sends the default name made from an invalid machine name', async () => {
    t.context.hostname = 'Ada’s MacBook Pro';
    useToken();
    beats(t, [OK]);
    await runIn(t.context, ['runner', 'start']);
    expect(heartbeats(t)[0]?.runner).toBe('Ada-s-MacBook-Pro');
  });
});
