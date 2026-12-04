import { randomBytes } from 'node:crypto';
import {
  link,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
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

function sideFile(file: string, kind: string): string {
  return `${file}.${process.pid}.${randomBytes(6).toString('hex')}.${kind}`;
}

async function linkAs(source: string, file: string): Promise<boolean> {
  try {
    await link(source, file);
    return true;
  } catch (error) {
    if (hasCode(error, 'EEXIST')) return false;
    throw error;
  }
}

async function create(file: string): Promise<boolean> {
  const temporary = sideFile(file, 'tmp');
  await writeFile(temporary, String(process.pid), { mode: 0o600 });
  try {
    return await linkAs(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function readText(file: string): Promise<string | undefined> {
  return readFile(file, 'utf8').catch(() => undefined);
}

const CLOCK_TICKS_PER_SECOND = 100;
const START_TIME_SLACK_MS = 2000;

async function startedAt(pid: number): Promise<number | undefined> {
  const [processStat, systemStat] = await Promise.all([
    readText(`/proc/${pid}/stat`),
    readText('/proc/stat'),
  ]);
  const boot = Number(/^btime (\d+)$/m.exec(systemStat ?? '')?.[1]);
  const ticks = Number(
    processStat?.slice(processStat.lastIndexOf(')') + 2).split(' ')[19],
  );
  if (!Number.isFinite(boot) || !Number.isFinite(ticks)) return undefined;
  return boot * 1000 + (ticks / CLOCK_TICKS_PER_SECOND) * 1000;
}

async function holderGone(file: string, text: string): Promise<boolean> {
  const pid = Number(text.trim());
  if (!Number.isInteger(pid) || pid <= 0 || !processAlive(pid)) return true;
  const [started, written] = await Promise.all([
    startedAt(pid),
    stat(file).then(
      (info) => info.mtimeMs,
      () => undefined,
    ),
  ]);
  return (
    started !== undefined &&
    written !== undefined &&
    written < started - START_TIME_SLACK_MS
  );
}

async function takeOver(file: string, stale: string): Promise<boolean> {
  const moved = sideFile(file, 'stale');
  try {
    await rename(file, moved);
  } catch {
    return false;
  }
  const text = await readText(moved);
  if (text !== stale) {
    await linkAs(moved, file).catch(() => false);
    await rm(moved, { force: true });
    return false;
  }
  await rm(moved, { force: true });
  return create(file);
}

export async function takeLock(file: string): Promise<boolean> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  if (await create(file)) return true;
  const text = await readText(file);
  if (text === undefined) return create(file);
  if (!(await holderGone(file, text))) return false;
  return takeOver(file, text);
}

export async function releaseLock(file: string): Promise<void> {
  if ((await readText(file))?.trim() === String(process.pid)) {
    await rm(file, { force: true });
  }
}

export async function lockHeld(file: string): Promise<boolean> {
  const text = await readText(file);
  return text !== undefined && !(await holderGone(file, text));
}
