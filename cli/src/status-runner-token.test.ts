import { mkdir, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  type FakeServer,
  type Reply,
  closedOrigin,
  startFakeServer,
} from './test/fake-server.ts';

const TOKEN = 'fdr_runner-token-for-tests-0000000000000000000';
const MACHINE_LINES = ['Hooks: none', 'Schedule: none', 'Last push: never'];

let server: FakeServer;
let context: FakeContext;

function useToken(origin: string): void {
  context.env = {
    ...context.env,
    FACTORYDECK_URL: origin,
    FACTORYDECK_RUNNER_TOKEN: TOKEN,
    FACTORYDECK_RUNNER_NAME: 'box-1',
  };
}

beforeEach(async () => {
  server = await startFakeServer();
  context = await fakeContext();
});

afterEach(async () => {
  await server.close();
  await removeContext(context);
});

describe('factorydeck status with a runner token', () => {
  it('prints the token name from me and the runner name', async () => {
    server.route('GET /api/cli/me', (received) =>
      received.authorization === `Bearer ${TOKEN}` &&
      received.runner === 'box-1'
        ? {
            status: 200,
            body: {
              account: {},
              machine: 'box-1',
              runnerToken: { id: 3, name: 'CI fleet' },
            },
          }
        : { status: 401, body: { error: 'Run factorydeck login' } },
    );
    useToken(server.origin);
    expect(await runIn(context, ['status'])).toEqual({
      code: 0,
      stdout: [
        `${server.origin}  runner token CI fleet  box-1  ok`,
        ...MACHINE_LINES,
      ],
      stderr: [],
    });
  });

  it.each([
    [
      { status: 401, body: { error: 'Run factorydeck login' } },
      'token refused',
    ],
    [{ status: 503 }, 'unreachable'],
  ] satisfies [Reply, string][])(
    'prints the result without a token name on %j',
    async (reply, result) => {
      server.route('GET /api/cli/me', [reply]);
      useToken(server.origin);
      expect(await runIn(context, ['status'])).toEqual({
        code: 1,
        stdout: [
          `${server.origin}  runner token  box-1  ${result}`,
          ...MACHINE_LINES,
        ],
        stderr: [],
      });
    },
  );

  it('prints unreachable when the server cannot be reached', async () => {
    const down = await closedOrigin();
    useToken(down);
    expect((await runIn(context, ['status'])).stdout[0]).toBe(
      `${down}  runner token  box-1  unreachable`,
    );
  });

  it('shows the stored login rather than the token for the same origin', async () => {
    server.route('GET /api/cli/me', [{ status: 200, body: {} }]);
    await mkdir(context.home, { recursive: true });
    await writeFile(
      context.credentials,
      JSON.stringify({
        version: 1,
        servers: {
          [server.origin]: {
            token: 'fdk_a',
            account: {
              id: 7,
              email: 'ada@example.test',
              name: 'Ada',
              role: 'dev',
            },
            machine: 'test-laptop',
            loggedInAt: '2026-01-02T03:04:05.000Z',
          },
        },
      }),
    );
    useToken(server.origin);
    expect((await runIn(context, ['status'])).stdout[0]).toBe(
      `${server.origin}  Ada ada@example.test  test-laptop  ok`,
    );
    expect(server.received.map(({ authorization }) => authorization)).toEqual([
      'Bearer fdk_a',
    ]);
  });
});
