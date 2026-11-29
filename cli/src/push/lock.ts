import { mkdir, open, readFile, rm } from 'node:fs/promises';
import path from 'node:path';

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return hasCode(error, 'EPERM');
  }
}

async function create(file: string): Promise<boolean> {
  try {
    const handle = await open(file, 'wx', 0o600);
    await handle.writeFile(String(process.pid), 'utf8');
    await handle.close();
    return true;
  } catch (error) {
    if (hasCode(error, 'EEXIST')) return false;
    throw error;
  }
}

async function holderGone(file: string): Promise<boolean> {
  const text = await readFile(file, 'utf8').catch(() => undefined);
  if (text === undefined) return true;
  const pid = Number(text.trim());
  return !Number.isInteger(pid) || pid <= 0 || !processAlive(pid);
}

export async function takeLock(file: string): Promise<boolean> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  if (await create(file)) return true;
  if (!(await holderGone(file))) return false;
  await rm(file, { force: true });
  return create(file);
}

export async function releaseLock(file: string): Promise<void> {
  await rm(file, { force: true });
}
