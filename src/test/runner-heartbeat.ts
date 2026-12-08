import { afterEach, beforeEach } from 'vitest';
import { runner } from '../db/schema.ts';
import { type AuthHarness, authHarness, signedIn } from './auth-app.ts';
import { type CliClient, bearer, cliClient } from './cli-client.ts';

export const HEARTBEAT_PATH = '/api/cli/runner/heartbeat';
export const INSTANCE = 'first-instance-0001';
export const RESTARTED = 'second-instance-002';
export const RUN_LOGIN = { error: 'Run factorydeck login' };
export const BEAT = {
  instance: INSTANCE,
  start: true,
  version: '2.2.0',
  agents: ['claude-code'],
  labels: [],
  slots: 2,
};
export const { start: _start, ...LATER_BEAT } = BEAT;

export interface HeartbeatTest extends CliClient {
  readonly h: AuthHarness;
  cookie: string;
  adaId: number;
  beat: (
    token: string,
    body: unknown,
    headers?: Record<string, string>,
  ) => Promise<Response>;
  runners: () => Promise<
    Omit<
      typeof runner.$inferSelect,
      'id' | 'connectionId' | 'tokenId' | 'ownProjects' | 'trackers'
    >[]
  >;
  runnerId: () => Promise<number>;
}

export async function answer(
  response: Response,
): Promise<{ status: number; body: unknown }> {
  return { status: response.status, body: (await response.json()) as unknown };
}

export function heartbeatTest(): HeartbeatTest {
  let harness: AuthHarness | undefined;
  const current = (): AuthHarness => {
    if (harness === undefined) throw new Error('No harness yet');
    return harness;
  };
  const client = cliClient(current);
  const test: HeartbeatTest = {
    ...client,
    get h() {
      return current();
    },
    cookie: '',
    adaId: 0,
    beat: (token, body, headers = {}) =>
      client.post(HEARTBEAT_PATH, body, { ...bearer(token), ...headers }),
    runners: () =>
      test.h.db
        .select({
          name: runner.name,
          instance: runner.instance,
          version: runner.version,
          agents: runner.agents,
          labels: runner.labels,
          slots: runner.slots,
          startedAt: runner.startedAt,
          lastSeenAt: runner.lastSeenAt,
        })
        .from(runner),
    runnerId: async () =>
      (await test.h.db.select({ id: runner.id }).from(runner))[0]?.id ?? 0,
  };
  beforeEach(async () => {
    harness = await authHarness();
    test.adaId = await test.h.addAccount('ada@example.test', { name: 'Ada' });
    test.cookie = await signedIn(test.h.app(), 'ada@example.test');
  });
  afterEach(async () => {
    await test.h.close();
  });
  return test;
}
