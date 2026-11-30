import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Lock from './push/lock.ts';
import { releaseLock } from './push/lock.ts';
import {
  type FakeContext,
  fakeContext,
  removeContext,
  runIn,
} from './test/fake-context.ts';
import {
  type FakeDashboard,
  startFakeDashboard,
} from './test/fake-dashboard.ts';
import {
  type Project,
  makeProject,
  saveToken,
  writeSession,
} from './test/push-fixtures.ts';

vi.mock('./push/lock.ts', async (importActual) => {
  const actual = await importActual<typeof Lock>();
  return {
    ...actual,
    releaseLock: vi.fn<typeof Lock.releaseLock>(actual.releaseLock),
  };
});

let context: FakeContext;
let dashboard: FakeDashboard;
let shop: Project;

const START = '2026-01-02T03:04:05.000Z';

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

function logPath(): string {
  return path.join(context.home, 'push.log');
}

async function logLines(): Promise<string[]> {
  const text = await readFile(logPath(), 'utf8').catch(() => '');
  return text.split('\n').filter((line) => line !== '');
}

async function oldLog(length: number): Promise<void> {
  const old = Array.from({ length }, (_, index) => `old ${index}`);
  await writeFile(logPath(), `${old.join('\n')}\n`);
}

function busy(): void {
  dashboard.offsetsReplies.push({ status: 503, body: {} });
}

function unreachable(): string {
  return `Could not reach ${dashboard.origin}, will send next time.`;
}

describe('the log of a manual push', () => {
  it('keeps the error of a failed push where status points', async () => {
    busy();
    expect(await runIn(context, ['push'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [unreachable()],
    });
    expect(await logLines()).toEqual([`${START} error: ${unreachable()}`]);
    const status = await runIn(context, ['status']);
    expect(status.stdout.at(-1)).toMatch(
      new RegExp(`^Last push: .+, failed \\(see ${logPath()}\\)$`),
    );
  });

  it('logs every stderr line and no summary, an invalid dashboard.url included', async () => {
    const broken = await makeProject(context, 'broken', {
      dashboard: 'not-a-url',
    });
    await writeSession(context, 's-2', broken.root, ['r3']);
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(0);
    expect(ran.stdout).toHaveLength(1);
    expect(ran.stderr).toEqual([`Invalid dashboard.url in ${broken.root}`]);
    expect(await logLines()).toEqual([
      `${START} error: Invalid dashboard.url in ${broken.root}`,
    ]);
  });

  it('writes nothing when a push succeeds', async () => {
    expect((await runIn(context, ['push'])).code).toBe(0);
    await expect(readFile(logPath())).rejects.toThrow('ENOENT');
  });

  it('logs an unreadable credentials file', async () => {
    await writeFile(context.credentials, '{ not json');
    const ran = await runIn(context, ['push']);
    expect(ran.code).toBe(1);
    expect(ran.stderr).toHaveLength(1);
    expect(await logLines()).toEqual([`${START} error: ${ran.stderr[0]}`]);
  });

  it('logs each line of an unexpected error and still throws it', async () => {
    context.exec = () => Promise.reject(new Error('boom\nsecond line'));
    await expect(runIn(context, ['push'])).rejects.toThrow('boom');
    expect(context.stderr).toEqual([]);
    expect(await logLines()).toEqual([
      `${START} error: boom`,
      `${START} error: second line`,
    ]);
  });

  it('logs an unexpected error that stops it from taking the lock', async () => {
    await writeFile(logPath(), '');
    await chmod(context.home, 0o500);
    try {
      await expect(runIn(context, ['push'])).rejects.toThrow('EACCES');
    } finally {
      await chmod(context.home, 0o700);
    }
    expect(await logLines()).toEqual([
      expect.stringMatching(`^${START} error: EACCES`),
    ]);
  });

  it('trims push.log to its last 1000 lines when it fails', async () => {
    await oldLog(1005);
    busy();
    await runIn(context, ['push']);
    const lines = await logLines();
    expect(lines).toHaveLength(1000);
    expect(lines[0]).toBe('old 6');
    expect(lines.at(-1)).toBe(`${START} error: ${unreachable()}`);
  });

  it('trims push.log when it succeeds', async () => {
    await oldLog(1005);
    expect((await runIn(context, ['push'])).code).toBe(0);
    const lines = await logLines();
    expect(lines).toHaveLength(1000);
    expect(lines[0]).toBe('old 5');
    expect(lines.at(-1)).toBe('old 1004');
  });

  it('trims push.log when it throws', async () => {
    await oldLog(1005);
    context.exec = () => Promise.reject(new Error('boom'));
    await expect(runIn(context, ['push'])).rejects.toThrow('boom');
    const lines = await logLines();
    expect(lines).toHaveLength(1000);
    expect(lines.at(-1)).toBe(`${START} error: boom`);
  });

  it('logs an unexpected error from releasing the lock and still trims', async () => {
    await oldLog(1005);
    vi.mocked(releaseLock).mockRejectedValueOnce(new Error('EPERM: push.lock'));
    await expect(runIn(context, ['push'])).rejects.toThrow('EPERM');
    const lines = await logLines();
    expect(lines).toHaveLength(1000);
    expect(lines.at(-1)).toBe(`${START} error: EPERM: push.lock`);
  });

  it('logs and trims nothing while another push is running', async () => {
    await oldLog(1005);
    await writeFile(path.join(context.home, 'push.lock'), String(process.pid));
    expect((await runIn(context, ['push'])).stdout).toEqual([
      'Another push is running.',
    ]);
    expect(await logLines()).toHaveLength(1005);
  });

  it('does not log a usage error', async () => {
    expect((await runIn(context, ['push', '--nope'])).code).toBe(2);
    await expect(readFile(logPath())).rejects.toThrow('ENOENT');
  });

  it('prints and exits the same when push.log cannot be written', async () => {
    await mkdir(logPath(), { recursive: true });
    busy();
    expect(await runIn(context, ['push'])).toEqual({
      code: 1,
      stdout: [],
      stderr: [unreachable()],
    });
  });
});
