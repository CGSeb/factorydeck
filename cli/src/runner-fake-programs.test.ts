import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAKE_DOCKER, fakeDocker } from './test/docker-fixtures.ts';
import { JobTest, fakeAgent } from './test/job-fixtures.ts';

const t = new JobTest();
const groups: number[] = [];

beforeEach(async () => {
  t.root = await mkdtemp(path.join(tmpdir(), 'factorydeck-fake-test-'));
  t.bin = path.join(t.root, 'bin');
  t.fake = path.join(t.root, 'fake');
  await mkdir(t.bin);
  await mkdir(t.fake);
});

function alive(group: number): boolean {
  try {
    process.kill(-group, 0);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  for (const group of groups.splice(0)) {
    if (alive(group)) process.kill(-group, 'SIGKILL');
  }
  await rm(t.root, { recursive: true, force: true });
});

async function startWaiting(program: string, args: string[]): Promise<number> {
  const child = spawn(path.join(t.bin, program), args, {
    env: { ...process.env, FAKE_DIR: t.fake },
    detached: true,
    stdio: 'ignore',
  });
  const group = child.pid ?? 0;
  expect(group).toBeGreaterThan(0);
  groups.push(group);
  await vi.waitFor(() => access(path.join(t.fake, 'waiting')), {
    timeout: 10_000,
    interval: 10,
  });
  return group;
}

async function aliveAfterItsFolder(group: number): Promise<boolean> {
  expect(alive(group)).toBe(true);
  await rm(t.root, { recursive: true, force: true });
  const deadline = Date.now() + 4_000;
  while (alive(group) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return alive(group);
}

const WAITING = 'touch "$FAKE_DIR/waiting"';
const DOWN = ['compose', '-p', 'fd-run-3', 'down', '-v', '--remove-orphans'];

describe('a fake program still waiting when its test removes its folder', () => {
  it('ends, as a docker command waiting for a file', async () => {
    await fakeDocker(t.bin);
    const down = `${WAITING}\nwait_for never\n`;
    await writeFile(path.join(t.fake, 'down.sh'), down);
    const group = await startWaiting('docker', DOWN);
    expect(await aliveAfterItsFolder(group)).toBe(false);
  });

  it('ends, as a hanging docker command that ignores SIGTERM', async () => {
    await fakeDocker(t.bin, `${WAITING}\n${FAKE_DOCKER}`);
    await writeFile(path.join(t.fake, 'hang'), 'info\n');
    const group = await startWaiting('docker', ['info']);
    expect(await aliveAfterItsFolder(group)).toBe(false);
  });

  it('ends, as an agent waiting for a file', async () => {
    await fakeAgent(t, 'claude', `${WAITING}\nwait_for never`);
    const group = await startWaiting('claude', []);
    expect(await aliveAfterItsFolder(group)).toBe(false);
  });
});
