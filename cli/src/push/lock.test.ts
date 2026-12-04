import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lockHeld, releaseLock, takeLock } from './lock.ts';

const DEAD_PID = '2147483646';

let folder: string;
let lock: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'factorydeck-lock-'));
  lock = path.join(folder, 'push.lock');
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function taken(results: boolean[]): number {
  return results.filter(Boolean).length;
}

describe('the push lock', () => {
  it('holds the process id from the moment it exists', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => takeLock(lock)),
    );
    expect(taken(results)).toBe(1);
    expect(await readFile(lock, 'utf8')).toBe(String(process.pid));
  });

  it('lets one of many pushes take over a stale lock', async () => {
    await writeFile(lock, DEAD_PID);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => takeLock(lock)),
    );
    expect(taken(results)).toBe(1);
    expect(await readFile(lock, 'utf8')).toBe(String(process.pid));
    expect(await readdir(folder)).toEqual(['push.lock']);
  });

  it('keeps the lock of a live process, and releases only its own', async () => {
    await writeFile(lock, String(process.ppid));
    expect(await takeLock(lock)).toBe(false);
    await releaseLock(lock);
    expect(await readFile(lock, 'utf8')).toBe(String(process.ppid));
  });

  it('takes over a lock written before its holder process started', async () => {
    await writeFile(lock, String(process.ppid));
    await utimes(lock, 1, 1);
    expect(await takeLock(lock)).toBe(true);
    expect(await readFile(lock, 'utf8')).toBe(String(process.pid));
  });

  it('reports no held lock when its holder started after the lock was written', async () => {
    await writeFile(lock, String(process.ppid));
    await utimes(lock, 1, 1);
    expect(await lockHeld(lock)).toBe(false);
  });
});
