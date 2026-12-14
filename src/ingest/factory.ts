import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { readRange } from './files.ts';
import {
  type LogRecord,
  isSidechain,
  parseRecord,
  stringOf,
  timestampOf,
} from './records.ts';

export const FACTORY_FILE = join('docs', 'agents', 'factory.yml');

export function factoryFile(root: string): string {
  return join(root, FACTORY_FILE);
}

interface LogStart {
  cwd: string | undefined;
  firstAt: Date | undefined;
}

function notice(found: LogStart, record: LogRecord, main: boolean): boolean {
  found.firstAt ??= timestampOf(record);
  const cwd = stringOf(record, 'cwd');
  if (found.cwd === undefined && cwd !== undefined && cwd !== '') {
    found.cwd = cwd;
  }
  return found.cwd !== undefined && (main || found.firstAt !== undefined);
}

const HEAD_BYTES = 64 * 1024;

/** Scans the first bytes of a log without a stream; `more` when its start lies further than they reach. */
async function scanHead(
  path: string,
  main: boolean,
): Promise<LogStart | 'more' | undefined> {
  const head = await readRange(path, 0, HEAD_BYTES).catch(() => undefined);
  if (head === undefined) return undefined;
  const whole = head.length < HEAD_BYTES;
  const lines = head.toString('utf8').split('\n');
  if (!whole) lines.pop();
  const found: LogStart = { cwd: undefined, firstAt: undefined };
  for (const line of lines) {
    const record = parseRecord(line.trim());
    if (record === undefined || (main && isSidechain(record))) continue;
    if (notice(found, record, main)) return found;
  }
  return whole ? found : 'more';
}

async function scanLog(
  path: string,
  main: boolean,
): Promise<LogStart | undefined> {
  const head = await scanHead(path, main);
  if (head !== 'more') return head;
  const found: LogStart = { cwd: undefined, firstAt: undefined };
  const lines = createInterface({
    input: createReadStream(path, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  try {
    for await (const line of lines) {
      const record = parseRecord(line.trim());
      if (record === undefined || (main && isSidechain(record))) continue;
      if (notice(found, record, main)) break;
    }
  } catch {
    return undefined;
  } finally {
    lines.close();
  }
  return found;
}

export interface SessionLogs {
  main: string | undefined;
  subAgents: { id: string; path: string }[];
}

export async function sessionCwd(
  logs: SessionLogs,
): Promise<string | null | undefined> {
  if (logs.main !== undefined) {
    const main = await scanLog(logs.main, true);
    if (main === undefined) return undefined;
    if (main.cwd !== undefined) return main.cwd;
  }
  const candidates: CwdCandidate[] = [];
  for (const agent of logs.subAgents) {
    const start = await scanLog(agent.path, false);
    if (start === undefined) return undefined;
    if (start.cwd === undefined) continue;
    candidates.push({ id: agent.id, cwd: start.cwd, firstAt: start.firstAt });
  }
  return earliestCwd(candidates);
}

export interface CwdCandidate {
  id: string;
  cwd: string;
  firstAt: Date | undefined;
}

/** Working directory of the sub-agent that started first, by id on a tie; one without a time comes last. */
export function earliestCwd(
  candidates: readonly CwdCandidate[],
): string | null {
  const time = (candidate: CwdCandidate): number =>
    candidate.firstAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const sorted = candidates.toSorted(
    (a, b) => time(a) - time(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return sorted[0]?.cwd ?? null;
}
