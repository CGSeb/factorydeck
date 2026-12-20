import { isObject, parseObjectLine } from '../json.ts';
import { type FileHandle, open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { AgentEvent } from './agent-event.ts';
import { messageReset } from './codex-message-time.ts';
import { minuteTime } from './rate-limits.ts';

type Item = Record<string, unknown>;

export type CodexLimitKind = 'account' | 'model';

export interface CodexLimit {
  resetsAt: number;
  notice: AgentEvent;
}

export interface CodexLimitQuery {
  codexHome: string;
  threadId: string;
  kind: CodexLimitKind;
  message: string;
  startedAt: number;
  exitedAt: number;
}

interface Window {
  resetsAt: number;
  minutes: number;
}

const LIMIT_MESSAGE = /You['’]ve hit your usage limit/;
const MODEL_LIMIT = /usage limit for /;
const PREFIX = 'rollout-';
const SUFFIX = '.jsonl';
const NEWLINE = 0x0a;
export const CHUNK_BYTES = 64 * 1024;
const TYPE_NAMES = new Map([
  [300, '5-hour'],
  [10_080, 'weekly'],
]);

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function usageLimitKind(message: string): CodexLimitKind | undefined {
  if (!LIMIT_MESSAGE.test(message)) return undefined;
  return MODEL_LIMIT.test(message) ? 'model' : 'account';
}

export function codexHomeOf(
  env: Record<string, string | undefined>,
  repo: string,
  home: string,
): string {
  const value = env['CODEX_HOME'];
  if (value === undefined || value === '') return path.join(home, '.codex');
  return path.resolve(repo, value);
}

function isSessionName(name: string, threadId: string): boolean {
  const base = path.basename(name);
  if (!base.startsWith(PREFIX) || !base.endsWith(SUFFIX)) return false;
  return base.slice(PREFIX.length, -SUFFIX.length).includes(threadId);
}

export async function sessionFileOf(
  codexHome: string,
  threadId: string,
): Promise<string | undefined> {
  const folder = path.join(codexHome, 'sessions');
  const names = await readdir(folder, { recursive: true });
  let latest: { file: string; modified: number } | undefined;
  for (const name of names) {
    if (!isSessionName(name, threadId)) continue;
    const file = path.join(folder, name);
    const stats = await stat(file);
    if (!stats.isFile()) continue;
    if (latest === undefined || stats.mtimeMs > latest.modified) {
      latest = { file, modified: stats.mtimeMs };
    }
  }
  return latest?.file;
}

async function chunkBefore(handle: FileHandle, end: number): Promise<Buffer> {
  const size = Math.min(CHUNK_BYTES, end);
  const chunk = Buffer.alloc(size);
  const { bytesRead } = await handle.read(chunk, 0, size, end - size);
  return chunk.subarray(0, bytesRead);
}

export async function* linesFromEnd(file: string): AsyncGenerator<string> {
  const handle = await open(file, 'r');
  try {
    let position = (await handle.stat()).size;
    let rest = Buffer.alloc(0);
    while (position > 0) {
      const chunk = await chunkBefore(handle, position);
      position -= Math.min(CHUNK_BYTES, position);
      const data = Buffer.concat([chunk, rest]);
      let end = data.length;
      let newline = end > 0 ? data.lastIndexOf(NEWLINE, end - 1) : -1;
      while (newline !== -1) {
        yield data.subarray(newline + 1, end).toString('utf8');
        end = newline;
        newline = end > 0 ? data.lastIndexOf(NEWLINE, end - 1) : -1;
      }
      rest = data.subarray(0, end);
    }
    yield rest.toString('utf8');
  } finally {
    await handle.close();
  }
}

function rateLimitsOf(record: Item): Item | undefined {
  const payload = record['payload'];
  if (record['type'] !== 'event_msg' || !isObject(payload)) return undefined;
  if (payload['type'] !== 'token_count') return undefined;
  const limits = payload['rate_limits'];
  return isObject(limits) ? limits : undefined;
}

export async function lastRateLimits(
  file: string,
  startedAt: number,
): Promise<Item | undefined> {
  for await (const line of linesFromEnd(file)) {
    const record = parseObjectLine(line);
    if (record === undefined) continue;
    const timestamp = record['timestamp'];
    const time =
      typeof timestamp === 'string' ? Date.parse(timestamp) : Number.NaN;
    if (time < startedAt) return undefined;
    const limits = rateLimitsOf(record);
    if (limits === undefined || Number.isNaN(time)) continue;
    if (isObject(limits['primary']) || isObject(limits['secondary'])) {
      return limits;
    }
  }
  return undefined;
}

function windowOf(value: unknown, exitedAt: number): Window | undefined {
  if (!isObject(value)) return undefined;
  const used = value['used_percent'];
  const reset = value['resets_at'];
  if (!isNumber(used) || !isNumber(reset) || used < 100) return undefined;
  const resetsAt = reset * 1000;
  if (resetsAt <= exitedAt || Number.isNaN(new Date(resetsAt).getTime())) {
    return undefined;
  }
  const minutes = value['window_minutes'];
  return { resetsAt, minutes: isNumber(minutes) ? minutes : -Infinity };
}

function later(best: Window | undefined, next: Window): Window {
  if (best === undefined || next.resetsAt > best.resetsAt) return next;
  if (next.resetsAt === best.resetsAt && next.minutes > best.minutes) {
    return next;
  }
  return best;
}

export function limitWindow(
  limits: Item,
  exitedAt: number,
): Window | undefined {
  let best: Window | undefined;
  for (const value of [limits['primary'], limits['secondary']]) {
    const window = windowOf(value, exitedAt);
    if (window !== undefined) best = later(best, window);
  }
  return best;
}

function typeName(window: Window, limits: Item, kind: CodexLimitKind): string {
  const type = TYPE_NAMES.get(window.minutes) ?? 'usage';
  const name = limits['limit_name'];
  if (kind !== 'model' || typeof name !== 'string' || name === '') return type;
  return `${type} ${name}`;
}

async function snapshotWindow(
  query: CodexLimitQuery,
): Promise<{ window: Window; limits: Item } | undefined> {
  try {
    const file = await sessionFileOf(query.codexHome, query.threadId);
    if (file === undefined) return undefined;
    const limits = await lastRateLimits(file, query.startedAt);
    if (limits === undefined) return undefined;
    const window = limitWindow(limits, query.exitedAt);
    return window === undefined ? undefined : { window, limits };
  } catch {
    return undefined;
  }
}

function limitOf(resetsAt: number, type: string): CodexLimit {
  return {
    resetsAt,
    notice: {
      kind: 'notice',
      message: `Hit the ${type} rate limit, resets at ${minuteTime(resetsAt)}`,
    },
  };
}

export async function codexLimit(
  query: CodexLimitQuery,
): Promise<CodexLimit | undefined> {
  const snapshot = await snapshotWindow(query);
  if (snapshot !== undefined) {
    const { window, limits } = snapshot;
    return limitOf(window.resetsAt, typeName(window, limits, query.kind));
  }
  const resetsAt = messageReset(query.message, query.exitedAt);
  return resetsAt === undefined ? undefined : limitOf(resetsAt, 'usage');
}
