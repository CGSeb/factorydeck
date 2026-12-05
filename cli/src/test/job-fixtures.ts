import { execFileSync } from 'node:child_process';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import {
  type FakeContext,
  type Ran,
  fakeContext,
  removeContext,
  runIn,
} from './fake-context.ts';
import {
  type FakeServer,
  type Received,
  type Reply,
  startFakeServer,
} from './fake-server.ts';
import { BEAT, CLAIM, entry, saveServers } from './runner-fixtures.ts';
import { WAIT_FOR, fakeDocker } from './docker-fixtures.ts';
import { shutDown } from './job-shutdown.ts';
import { TestClock } from './test-clock.ts';

export const REMOTE = 'git.example.test/acme/widgets';
export const SLUG = 'widgets';

export interface ClaimedRunBody {
  id: number;
  jobId: number;
  attempt: number;
  project: { slug: string; remote: string };
  issue: number;
  agent: string;
}

export const RUN: ClaimedRunBody = {
  id: 41,
  jobId: 7,
  attempt: 1,
  project: { slug: SLUG, remote: REMOTE },
  issue: 12,
  agent: 'claude-code',
};

export interface SentEvent {
  sequence: number;
  time: string;
  kind: string;
  message: string;
}

export class JobTest {
  server!: FakeServer;
  context!: FakeContext;
  clock!: TestClock;
  root!: string;
  bin!: string;
  fake!: string;
  cancel: number[] = [];
  drop: number[] = [];
  beat: Reply | undefined;
  heartbeatSeconds = 30;
  ran: Promise<Ran> | undefined;
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore', env: gitEnv() });
}

let gitConfig = '';

function gitEnv(): Record<string, string | undefined> {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: gitConfig,
    GIT_CONFIG_NOSYSTEM: '1',
  };
}

export async function makeRemote(
  t: JobTest,
  name = 'acme/widgets',
  branch = 'main',
): Promise<string> {
  const bare = path.join(t.root, 'remotes', `${name}.git`);
  const work = path.join(t.root, 'work', name);
  await mkdir(work, { recursive: true });
  git(['init', '--quiet', `--initial-branch=${branch}`, work], t.root);
  await writeFile(path.join(work, 'README.md'), `# ${name}\n`);
  git(['add', '.'], work);
  git(
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.test',
      'commit',
      '--quiet',
      '-m',
      'first',
    ],
    work,
  );
  git(['clone', '--quiet', '--bare', work, bare], t.root);
  return work;
}

export const fakeClaude = (t: JobTest, body: string): Promise<void> =>
  fakeAgent(t, 'claude', body);

export async function fakeAgent(
  t: JobTest,
  program: string,
  body: string,
): Promise<void> {
  const script = [
    '#!/bin/sh',
    'cat > "$FAKE_DIR/stdin.txt"',
    `printf '%s\\n' "$@" > "$FAKE_DIR/args.txt"`,
    'pwd > "$FAKE_DIR/cwd.txt"',
    'env > "$FAKE_DIR/env.txt"',
    WAIT_FOR,
    body,
    '',
  ].join('\n');
  await writeFile(path.join(t.bin, program), script);
  await chmod(path.join(t.bin, program), 0o755);
}

export async function stream(t: JobTest, lines: unknown[]): Promise<string> {
  const file = path.join(t.fake, 'stream.jsonl');
  await writeFile(
    file,
    lines
      .map((line) => (typeof line === 'string' ? line : JSON.stringify(line)))
      .join('\n') + '\n',
  );
  return file;
}

export function routesOf(t: JobTest, key: string): Received[] {
  return t.server.received.filter(
    (received) => `${received.method} ${received.path}` === key,
  );
}

export function eventsKey(runId = RUN.id): string {
  return `POST /api/cli/runner/runs/${String(runId)}/events`;
}

export function completeKey(runId = RUN.id): string {
  return `POST /api/cli/runner/runs/${String(runId)}/complete`;
}

export function eventsIn(body: unknown): SentEvent[] {
  if (typeof body !== 'object' || body === null || !('events' in body)) {
    return [];
  }
  const events: unknown = body.events;
  const list: unknown[] = Array.isArray(events) ? events : [];
  return list.filter(
    (event): event is SentEvent =>
      typeof event === 'object' && event !== null && 'sequence' in event,
  );
}

export function sentEvents(t: JobTest, runId = RUN.id): SentEvent[] {
  const seen = new Map<number, SentEvent>();
  for (const received of routesOf(t, eventsKey(runId))) {
    for (const event of eventsIn(received.body)) {
      seen.set(event.sequence, event);
    }
  }
  return [...seen.values()].sort((a, b) => a.sequence - b.sequence);
}

export function messages(t: JobTest, runId = RUN.id): string[] {
  return sentEvents(t, runId).map((event) => `${event.kind}: ${event.message}`);
}

export function claims(t: JobTest, runs: (ClaimedRunBody | Reply)[]): void {
  let index = 0;
  t.server.route(CLAIM, () => {
    const next = runs[index];
    index += 1;
    if (next === undefined) return { status: 204 };
    return typeof next === 'object' && 'id' in next
      ? { status: 200, body: { run: next } }
      : next;
  });
}

export function acceptRuns(t: JobTest, ...ids: number[]): void {
  for (const id of ids.length === 0 ? [RUN.id] : ids) {
    t.server.route(eventsKey(id), (received) => {
      const events = eventsIn(received.body);
      return { status: 200, body: { cursor: events.at(-1)?.sequence ?? 0 } };
    });
    t.server.route(completeKey(id), () => ({ status: 200, body: {} }));
  }
}

export function start(t: JobTest, args: string[] = []): Promise<Ran> {
  t.ran = runIn(t.context, ['runner', 'start', ...args]);
  return t.ran;
}

export async function stop(t: JobTest): Promise<Ran> {
  t.context.stopRunner?.();
  const ran = await t.ran;
  if (ran === undefined) throw new Error('The runner was not started');
  return ran;
}

export async function until(
  check: () => void | Promise<void>,
  timeout = 10_000,
): Promise<void> {
  await vi.waitFor(check, { timeout, interval: 10 });
}

export async function pass(t: JobTest, ms: number): Promise<void> {
  await until(() => expect(t.clock.waiting(ms)).toBeGreaterThan(0));
  t.clock.advance(ms);
}

export async function passUntil(
  t: JobTest,
  waits: number | number[],
  check: () => void | Promise<void>,
): Promise<void> {
  await until(async () => {
    for (const ms of [waits].flat()) {
      if (t.clock.waiting(ms) > 0) t.clock.advance(ms);
    }
    await check();
  });
}

export async function completed(t: JobTest, runId = RUN.id): Promise<unknown> {
  await until(() =>
    expect(routesOf(t, completeKey(runId)).length).toBeGreaterThan(0),
  );
  return routesOf(t, completeKey(runId)).at(-1)?.body;
}

export function repoOf(t: JobTest, slug = SLUG): string {
  const host = new URL(t.server.origin);
  return path.join(
    t.context.home,
    'runner',
    `${host.hostname}-${host.port}`,
    slug,
    'repo',
  );
}

function withoutDockerHost(
  env: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const { DOCKER_HOST: _host, ...rest } = env;
  return rest;
}

export function jobTest(): JobTest {
  const t = new JobTest();
  beforeEach(async () => {
    t.server = await startFakeServer();
    t.context = await fakeContext();
    t.clock = new TestClock();
    t.root = path.dirname(t.context.home);
    t.bin = path.join(t.root, 'bin');
    t.fake = path.join(t.root, 'fake');
    await mkdir(t.bin, { recursive: true });
    await mkdir(t.fake, { recursive: true });
    gitConfig = path.join(t.root, 'gitconfig');
    await writeFile(
      gitConfig,
      `[url "file://${t.root}/remotes/"]\n\tinsteadOf = https://git.example.test/\n`,
    );
    [t.cancel, t.drop, t.beat, t.heartbeatSeconds] = [[], [], undefined, 30];
    t.context.now = t.clock.now;
    t.context.sleep = t.clock.sleep;
    t.context.env = {
      ...withoutDockerHost(t.context.env),
      ...gitEnv(),
      PATH: `${t.bin}:${process.env['PATH'] ?? ''}`,
      FAKE_DIR: t.fake,
    };
    t.server.route(
      BEAT,
      () =>
        t.beat ?? {
          status: 200,
          body: {
            runnerId: 1,
            heartbeatSeconds: t.heartbeatSeconds,
            cancel: t.cancel,
            drop: t.drop,
          },
        },
    );
    t.server.route(CLAIM, () => ({ status: 204 }));
    await saveServers(t, { [t.server.origin]: entry('fdk_a') });
    await Promise.all([fakeClaude(t, 'exit 0'), fakeDocker(t.bin)]);
  });
  afterEach(async () => {
    await shutDown(t);
    t.ran = undefined;
    await t.server.close();
    await removeContext(t.context);
  });
  return t;
}

export async function open(t: JobTest, name: string): Promise<void> {
  await writeFile(path.join(t.fake, name), '');
}

export function line(value: unknown): string {
  return `echo '${JSON.stringify(value)}'`;
}

export function text(value: string): string {
  return line({
    type: 'assistant',
    message: { content: [{ type: 'text', text: value }] },
  });
}
