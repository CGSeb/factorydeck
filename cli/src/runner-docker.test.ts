import { execFileSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMAND_MS, docker } from './runner/docker.ts';
import { KILL_AFTER_MS } from './runner/process-group.ts';

let root = '';
let bin = '';
let pidFile = '';

async function hangingDocker(): Promise<void> {
  const script = `#!/bin/sh\necho $$ > "${pidFile}"\nwhile [ -d "${root}" ]; do sleep 0.02; done\n`;
  await writeFile(path.join(bin, 'docker'), script);
  await chmod(path.join(bin, 'docker'), 0o755);
}

async function dockerPid(): Promise<number> {
  let pid = 0;
  await vi.waitFor(
    async () => {
      pid = Number((await readFile(pidFile, 'utf8')).trim());
      expect(pid).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 10 },
  );
  return pid;
}

function withBin(): string {
  return `${bin}:${process.env['PATH'] ?? ''}`;
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'factorydeck-docker-test-'));
  bin = path.join(root, 'bin');
  pidFile = path.join(root, 'pid');
  await mkdir(bin);
  await hangingDocker();
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('a Docker command of the runner', () => {
  it('lets a cancel win over its 30 seconds reached in the same moment', async () => {
    const cancel = new AbortController();
    const waits: number[] = [];
    let wakeLimit: () => void = () => undefined;
    let time = 0;
    const result = docker(['info'], {
      cwd: root,
      env: { PATH: withBin() },
      signal: cancel.signal,
      now: () => time,
      sleep: (ms, signal) =>
        new Promise((resolve) => {
          waits.push(ms);
          if (ms === COMMAND_MS) wakeLimit = resolve;
          signal?.addEventListener('abort', () => resolve(), { once: true });
        }),
    });
    await dockerPid();
    time = COMMAND_MS;
    wakeLimit();
    cancel.abort();
    expect(await result).toEqual({ status: 'stopped' });
    expect(waits).toEqual([COMMAND_MS, KILL_AFTER_MS]);
  });
});

describe('a runner that exits while a detached down still runs', () => {
  it('leaves no temporary folder of it and keeps down running', async () => {
    const temp = path.join(root, 'tmp');
    await mkdir(temp);
    const module = path.join(import.meta.dirname, 'runner', 'docker.ts');
    const script = `const { detachedDocker } = await import(${JSON.stringify(module)});
const { readFile, readdir } = await import('node:fs/promises');
void detachedDocker(['compose', '-p', 'fd-run-3', 'down'], '/', process.env);
const running = async () =>
  (await readFile(${JSON.stringify(pidFile)}, 'utf8').catch(() => '')) !== '';
while (!(await running())) await new Promise((resolve) => setTimeout(resolve, 10));
console.log((await readdir(${JSON.stringify(temp)})).join(','));
process.exit(0);`;
    const printed = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      {
        encoding: 'utf8',
        env: { ...process.env, PATH: withBin(), TMPDIR: temp },
      },
    );
    const pid = await dockerPid();
    try {
      expect(printed.trim()).toMatch(/^factorydeck-docker-[^,]+$/);
      expect(await readdir(temp)).toEqual([]);
      expect(() => process.kill(pid, 0)).not.toThrow();
    } finally {
      process.kill(-pid, 'SIGKILL');
    }
  });
});
