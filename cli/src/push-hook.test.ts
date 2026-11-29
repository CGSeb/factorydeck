import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readState } from './push/state.ts';
import {
  type FakeContext,
  type Ran,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

let context: FakeContext;
let dashboard: FakeDashboard;

const START = '2026-01-02T03:04:05.000Z';

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
  const shop = await makeProject(context, 'shop', {
    dashboard: dashboard.origin,
  });
  await writeSession(context, 's-1', shop.root, ['r1', 'r2']);
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

function logPath(): string {
  return path.join(context.home, 'push.log');
}

async function logLines(): Promise<string[]> {
  const text = await readFile(logPath(), 'utf8').catch(() => '');
  return text.split('\n').filter((line) => line !== '');
}

function sent(): string {
  return `${dashboard.origin}: 1 sessions, 2 API calls, 0 frictions sent.`;
}

function nothingNew(): string {
  return `${dashboard.origin}: nothing new.`;
}

function background(target: FakeContext = context): Promise<Ran> {
  return runIn(target, ['push', '--background']);
}

async function sharingHome(): Promise<FakeContext> {
  const other = await fakeContext();
  other.env = { ...context.env };
  other.homedir = context.homedir;
  other.clock = context.clock;
  return other;
}

interface Hook {
  done: () => Promise<Ran | undefined>;
}

function hookDuringRun(other: FakeContext): Hook {
  let hook: Promise<Ran> | undefined;
  const exec = context.exec;
  context.exec = async (command, args, cwd) => {
    hook ??= background(other);
    await hook;
    return exec(command, args, cwd);
  };
  return { done: () => hook ?? Promise.resolve(undefined) };
}

const SILENT = { code: 0, stdout: [], stderr: [] };

describe('factorydeck push --hook', () => {
  it('starts the push in the background, prints nothing and ignores extra arguments', async () => {
    expect(
      await runIn(context, ['push', '--hook', '{"type":"turn-complete"}']),
    ).toEqual(SILENT);
    expect(
      await runIn(context, ['push', '--hook', '--server', dashboard.origin]),
    ).toEqual(SILENT);
    expect(context.started).toEqual([
      ['push', '--background'],
      ['push', '--background', '--server', dashboard.origin],
    ]);
    expect(dashboard.server.received).toEqual([]);
  });

  it.each([
    [['--hook']],
    [['nope', '--hook']],
    [['status', '--hook']],
    [['push', '--hook', '--server', 'not-a-url']],
    [['push', '--hook', '--server']],
  ])('exits 0 with no output and starts nothing on %j', async (argv) => {
    expect(await runIn(context, argv)).toEqual(SILENT);
    expect(context.started).toEqual([]);
  });

  it('drains the standard input before it exits', async () => {
    let drained = 0;
    context.drainInput = () => {
      drained += 1;
      return Promise.resolve();
    };
    await runIn(context, ['push', '--hook']);
    await runIn(context, ['nope', '--hook']);
    expect(drained).toBe(2);
  });

  it('logs a failed start and still exits 0 with no output', async () => {
    context.startBackground = () => Promise.reject(new Error('spawn EAGAIN'));
    expect(await runIn(context, ['push', '--hook'])).toEqual(SILENT);
    expect(await logLines()).toEqual([
      `${START} Could not start the push: spawn EAGAIN`,
    ]);
  });
});

describe('the background push', () => {
  it('sends, writes its summary to push.log with its time and records the push', async () => {
    expect(await background()).toEqual(SILENT);
    expect(sentThreads(dashboard)).toHaveLength(1);
    expect(await logLines()).toEqual([`${START} ${sent()}`]);
    const state = await readState(statePath(context));
    expect(state.lastPush).toEqual({
      startedAt: START,
      finishedAt: START,
      exitCode: 0,
    });
    expect(state.pendingSince).toBeNull();
    expect(context.sleeps).toEqual([]);
  });

  it('logs errors with an error: prefix', async () => {
    dashboard.offsetsReplies.push({ status: 503, body: {} });
    await background();
    expect(await logLines()).toEqual([
      `${START} error: Could not reach ${dashboard.origin}, will send next time.`,
    ]);
    const state = await readState(statePath(context));
    expect(state.lastPush?.exitCode).toBe(1);
  });

  it('keeps push.log to its last 1000 lines', async () => {
    await mkdir(context.home, { recursive: true });
    const old = Array.from({ length: 1005 }, (_, index) => `old ${index}`);
    await writeFile(logPath(), `${old.join('\n')}\n`);
    await background();
    const lines = await logLines();
    expect(lines).toHaveLength(1000);
    expect(lines[0]).toBe('old 6');
    expect(lines.at(-1)).toBe(`${START} ${sent()}`);
  });

  it('does nothing while another push holds the lock, and records it as pending', async () => {
    await mkdir(context.home, { recursive: true });
    await writeFile(path.join(context.home, 'push.lock'), String(process.pid));
    expect(await background()).toEqual(SILENT);
    expect(dashboard.server.received).toEqual([]);
    expect(await logLines()).toEqual([]);
    const state = await readState(statePath(context));
    expect(state.pendingSince).toBe(START);
  });

  it('waits until 30 seconds after the last push started, then catches up', async () => {
    expect((await runIn(context, ['push'])).code).toBe(0);
    context.clock += 10_000;
    const pendingWhileWaiting: (string | null)[] = [];
    const sleep = context.sleep;
    context.sleep = async (ms) => {
      pendingWhileWaiting.push(
        (await readState(statePath(context))).pendingSince,
      );
      return sleep(ms);
    };
    await background();
    expect(context.sleeps).toEqual([20_000]);
    expect(pendingWhileWaiting).toEqual(['2026-01-02T03:04:15.000Z']);
    expect(await logLines()).toEqual([
      `2026-01-02T03:04:35.000Z ${nothingNew()}`,
    ]);
    const state = await readState(statePath(context));
    expect(state.lastPush?.startedAt).toBe('2026-01-02T03:04:35.000Z');
    expect(state.pendingSince).toBeNull();
  });

  it('does not wait when the last push started in the future', async () => {
    await mkdir(context.home, { recursive: true });
    await writeFile(
      statePath(context),
      JSON.stringify({
        version: 1,
        servers: {},
        projects: {},
        lastPush: {
          startedAt: '2026-01-02T04:00:00.000Z',
          finishedAt: '2026-01-02T04:00:01.000Z',
          exitCode: 0,
        },
      }),
    );
    await background();
    expect(context.sleeps).toEqual([]);
    expect(sentThreads(dashboard)).toHaveLength(1);
  });

  it('runs once more after its window when a hook came while it was sending', async () => {
    const other = await sharingHome();
    const hook = hookDuringRun(other);
    try {
      await background();
      expect(await hook.done()).toEqual(SILENT);
      expect(other.sleeps).toEqual([]);
      expect(context.sleeps).toEqual([30_000]);
      expect(await logLines()).toEqual([
        `${START} ${sent()}`,
        `2026-01-02T03:04:35.000Z ${nothingNew()}`,
      ]);
      const state = await readState(statePath(context));
      expect(state.pendingSince).toBeNull();
    } finally {
      await removeContext(other);
    }
  });

  it('is started again by a manual push that a hook came during', async () => {
    const other = await sharingHome();
    const hook = hookDuringRun(other);
    try {
      expect((await runIn(context, ['push'])).code).toBe(0);
      await hook.done();
      expect(context.started).toEqual([['push', '--background']]);
      expect((await runIn(context, ['push'])).code).toBe(0);
      expect(context.started).toHaveLength(1);
    } finally {
      await removeContext(other);
    }
  });
});

describe('the last push in factorydeck status', () => {
  const started = new Date(2026, 0, 2, 3, 4, 59).toISOString();

  async function saveLastPush(
    finishedAt: string | null,
    exitCode: number | null,
  ): Promise<void> {
    await mkdir(context.home, { recursive: true });
    await writeFile(
      statePath(context),
      JSON.stringify({
        version: 1,
        servers: {},
        projects: {},
        lastPush: { startedAt: started, finishedAt, exitCode },
      }),
    );
  }

  async function lastLine(): Promise<string | undefined> {
    const ran = await runIn(context, ['status', '--server', 'https://c.test']);
    expect(ran.code).toBe(0);
    return ran.stdout.at(-1);
  }

  it('shows ok, failed with the log path, or never', async () => {
    expect(await lastLine()).toBe('Last push: never');
    await saveLastPush(started, 0);
    expect(await lastLine()).toBe('Last push: 2026-01-02 03:04, ok');
    await saveLastPush(started, 1);
    expect(await lastLine()).toBe(
      `Last push: 2026-01-02 03:04, failed (see ${logPath()})`,
    );
  });

  it('shows running while the push holds its lock, and failed once its process is gone', async () => {
    await saveLastPush(null, null);
    const lock = path.join(context.home, 'push.lock');
    await writeFile(lock, String(process.pid));
    expect(await lastLine()).toBe('Last push: 2026-01-02 03:04, running');
    await writeFile(lock, '2147483646');
    expect(await lastLine()).toBe(
      `Last push: 2026-01-02 03:04, failed (see ${logPath()})`,
    );
  });

  it('keeps the exit code of the servers', async () => {
    await saveLastPush(started, 0);
    dashboard.server.route('GET /api/cli/me', [{ status: 401, body: {} }]);
    const ran = await runIn(context, ['status']);
    expect(ran.code).toBe(1);
    expect(ran.stdout.at(-1)).toBe('Last push: 2026-01-02 03:04, ok');
  });
});
