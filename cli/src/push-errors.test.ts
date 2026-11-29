import { readFileSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type FakeDashboard,
  sentThreads,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import { readState } from './push/state.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import { closedOrigin } from './test/fake-server.ts';
import {
  type Project,
  makeProject,
  saveToken,
  statePath,
  writeSession,
} from './test/push-fixtures.ts';

let context: FakeContext;
let dashboard: FakeDashboard;
let shop: Project;

beforeEach(async () => {
  context = await fakeContext();
  dashboard = await startFakeDashboard();
  await saveToken(context, { [dashboard.origin]: dashboard.token });
  shop = await makeProject(context, 'shop', { dashboard: dashboard.origin });
  await writeSession(context, 's-1', shop.root, ['r1', 'r2']);
});

afterEach(async () => {
  await dashboard.close();
  await removeContext(context);
});

const origin = (): string => dashboard.origin;

describe('factorydeck push errors', () => {
  it('prints a refused token and leaves the other servers as they are', async () => {
    const other = await startFakeDashboard('fdk_other');
    try {
      await saveToken(context, {
        [dashboard.origin]: 'fdk_wrong',
        [other.origin]: other.token,
      });
      const blog = await makeProject(context, 'blog', {
        dashboard: other.origin,
      });
      await writeSession(context, 's-2', blog.root, ['r3']);
      const ran = await runIn(context, ['push']);
      expect(ran.code).toBe(1);
      expect(ran.stderr).toEqual([
        `Token refused by ${origin()}: run factorydeck login ${origin()}.`,
      ]);
      expect(ran.stdout).toEqual([
        `${other.origin}: 1 sessions, 1 API calls, 0 frictions sent.`,
      ]);
    } finally {
      await other.close();
    }
  });

  it('prints an unreachable server', async () => {
    const closed = await closedOrigin();
    await saveToken(context, { [closed]: 'fdk_x' });
    await writeFile(shop.factoryFile, `dashboard:\n  url: ${closed}\n`);
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Could not reach ${closed}, will send next time.`],
    });
  });

  it('prints a busy server (503) the same way', async () => {
    dashboard.ingestReplies.push({
      status: 503,
      body: { error: 'Busy, try again' },
    });
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(1);
    expect(ran.stderr).toEqual([
      `Could not reach ${origin()}, will send next time.`,
    ]);
  });

  it('asks the offsets again after an offset mismatch and sends from there', async () => {
    dashboard.ingestReplies.push({
      status: 409,
      body: {
        error: 'Offset mismatch',
        mismatches: [{ fileKey: 'claude-code/s-1/main', readTo: 0 }],
      },
    });
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(ran.stdout).toEqual([
      `${origin()}: 1 sessions, 2 API calls, 0 frictions sent.`,
    ]);
    expect(dashboard.offsetRequests).toEqual([
      ['claude-code/s-1/main'],
      ['claude-code/s-1/main'],
    ]);
  });

  it('stops a server after a second offset mismatch', async () => {
    const mismatch = {
      status: 409,
      body: {
        error: 'Offset mismatch',
        mismatches: [{ fileKey: 'claude-code/s-1/main', readTo: 7 }],
      },
    };
    dashboard.ingestReplies.push(mismatch, mismatch);
    const ran = await runIn(context, ['push']);
    expect(ran).toEqual({
      code: 1,
      stdout: [],
      stderr: [`Offset mismatch on ${origin()}, will send next time.`],
    });
  });

  it.each([
    [
      400,
      { error: 'Body is not valid JSON', path: '' },
      'Body is not valid JSON',
    ],
    [409, { error: 'Not a known refusal' }, 'Not a known refusal'],
    [404, undefined, 'Unexpected answer'],
  ])(
    'prints a refusal (%i) and fails again next time',
    async (status, body, error) => {
      dashboard.ingestReplies.push({ status, body });
      const ran = await runIn(context, ['push']);
      expect(ran).toEqual({
        code: 1,
        stdout: [],
        stderr: [`${origin()} refused the data: ${error} (${status}).`],
      });
      const again = await runIn(context, ['push']);
      expect(again.code).toBe(0);
      expect(sentThreads(dashboard)).toHaveLength(1);
    },
  );

  it('prints what was accepted before a failure part-way', async () => {
    const big = await makeProject(context, 'big', {
      dashboard: dashboard.origin,
    });
    const ids = Array.from({ length: 16_000 }, (_, index) => `b${index}`);
    const log = await writeSession(context, 's-big', big.root, ids);
    expect((await stat(log)).size).toBeGreaterThan(4 * 1024 * 1024);
    let calls = 0;
    let duringSecondBatch = '';
    dashboard.server.route('POST /api/cli/ingest', () => {
      calls += 1;
      if (calls === 2) {
        duringSecondBatch = readFileSync(statePath(context), 'utf8');
      }
      return calls === 1
        ? { status: 200, body: { sessions: 2, threads: 2, apiCalls: 9 } }
        : { status: 400, body: { error: 'Bad batch' } };
    });
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(1);
    expect(ran.stdout).toEqual([
      `${origin()}: 2 sessions, 9 API calls, 0 frictions sent.`,
    ]);
    expect(ran.stderr).toEqual([
      `${origin()} refused the data: Bad batch (400).`,
    ]);
    const [accepted] = dashboard.server.received
      .filter((r) => r.path === '/api/cli/ingest')
      .map((r) => r.body as { threads: { fileKey: string; readTo: number }[] });
    const readToOf = (key: string): number | undefined =>
      accepted?.threads.find((t) => t.fileKey === key)?.readTo;
    const bigReadTo = readToOf('claude-code/s-big/main');
    expect(bigReadTo).toBeLessThan((await stat(log)).size);
    const saved = await readState(statePath(context));
    const entries = saved.servers[origin()] ?? {};
    expect(entries['claude-code/s-big/main']).toMatchObject({
      readTo: bigReadTo,
      size: bigReadTo,
    });
    expect(entries['claude-code/s-1/main']?.readTo).toBe(
      readToOf('claude-code/s-1/main'),
    );
    expect(saved.lastPush?.exitCode).toBe(1);
    const whileRunning = JSON.parse(duringSecondBatch) as typeof saved;
    expect(whileRunning.lastPush).toEqual({
      startedAt: saved.lastPush?.startedAt,
      finishedAt: null,
      exitCode: null,
    });
    expect(
      whileRunning.servers[origin()]?.['claude-code/s-big/main']?.readTo,
    ).toBe(bigReadTo);
  }, 30_000);

  it('says another push is running while the lock is held, and takes over a stale lock', async () => {
    await mkdir(context.home, { recursive: true });
    const lock = path.join(context.home, 'push.lock');
    await writeFile(lock, String(process.pid));
    expect(await runIn(context, ['push'])).toEqual({
      code: 0,
      stdout: ['Another push is running.'],
      stderr: [],
    });
    expect(dashboard.server.received).toEqual([]);
    await writeFile(lock, '2147483646');
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(sentThreads(dashboard)).toHaveLength(1);
    await expect(stat(lock)).rejects.toThrow('ENOENT');
  });

  it('lets only one of two pushes at once run', async () => {
    const second = await fakeContext();
    try {
      second.env = { ...context.env };
      second.homedir = context.homedir;
      const [a, b] = await Promise.all([
        runIn(context, ['push']),
        runIn(second, ['push']),
      ]);
      const outputs = [a.stdout, b.stdout].flat();
      expect(outputs).toContain('Another push is running.');
      expect([a.code, b.code]).toEqual([0, 0]);
      expect(sentThreads(dashboard)).toHaveLength(1);
    } finally {
      await removeContext(second);
    }
  });

  it('counts an unreadable state as no state', async () => {
    await mkdir(context.home, { recursive: true });
    await writeFile(statePath(context), '{ not json');
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(ran.stdout).toEqual([
      `${origin()}: 1 sessions, 2 API calls, 0 frictions sent.`,
    ]);
    const saved = await readState(statePath(context));
    expect(saved.lastPush?.exitCode).toBe(0);
  });
});
