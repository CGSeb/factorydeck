import { mkdir, writeFile } from 'node:fs/promises';
import { afterEach, beforeEach } from 'vitest';
import {
  type FakeContext,
  fakeContext,
  removeContext,
} from './fake-context.ts';
import {
  type FakeServer,
  type Received,
  type Reply,
  startFakeServer,
} from './fake-server.ts';

export const WARNING =
  'A runner lets coding agents run every command without asking for permission. Run it only in a container or a virtual machine.';
export const BEAT = 'POST /api/cli/runner/heartbeat';
export const CLAIM = 'POST /api/cli/runner/claim';
export const OK: Reply = {
  status: 200,
  body: { runnerId: 1, heartbeatSeconds: 30 },
};

export class RunnerTest {
  server!: FakeServer;
  context!: FakeContext;
}

export function entry(token: string, machine = 'build-box'): object {
  return {
    token,
    account: { id: 7, email: 'ada@example.test', name: 'Ada', role: 'dev' },
    machine,
    loggedInAt: '2026-01-02T03:04:05.000Z',
  };
}

export async function saveServers(
  t: RunnerTest,
  servers: Record<string, object>,
): Promise<void> {
  await mkdir(t.context.home, { recursive: true });
  await writeFile(
    t.context.credentials,
    JSON.stringify({ version: 1, servers }, null, 2),
  );
}

export function beats(t: RunnerTest, replies: Reply[]): void {
  let index = 0;
  t.server.route(BEAT, () => {
    const reply = replies[index];
    index += 1;
    if (reply !== undefined) return reply;
    t.context.stopRunner?.();
    return 'hang';
  });
}

export function heartbeats(t: RunnerTest): Received[] {
  return t.server.received.filter(
    (received) => `${received.method} ${received.path}` === BEAT,
  );
}

export function connected(
  origin: string,
  details = 'Agents: none · Slots: 1',
): string[] {
  return [
    `Runner build-box connected to ${origin}`,
    details,
    'Waiting for jobs.',
  ];
}

export function runnerTest(): RunnerTest {
  const t = new RunnerTest();
  beforeEach(async () => {
    t.server = await startFakeServer();
    t.context = await fakeContext();
    t.context.env = { ...t.context.env, PATH: '' };
    t.server.route(CLAIM, () => ({ status: 204 }));
    await saveServers(t, { [t.server.origin]: entry('fdk_a') });
  });
  afterEach(async () => {
    await t.server.close();
    await removeContext(t.context);
  });
  return t;
}
