import { readFile } from 'node:fs/promises';
import {
  type BatchFriction,
  type BatchThread,
  PARSER_VERSION,
  type ReaderState,
} from '../../../src/cli-ingest/batch.ts';
import { frictionSchema } from '../../../src/cli-ingest/friction-schema.ts';
import { readRange } from '../../../src/ingest/files.ts';
import {
  type SubAgentMeta,
  parseSubAgentMeta,
  readClaudeCodeLog,
} from '../../../src/ingest/readers/claude-code.ts';
import { readCodexLog } from '../../../src/ingest/readers/codex.ts';
import type {
  ReadResult,
  ReaderFriction,
} from '../../../src/ingest/readers/reader.ts';
import type { PushLog } from './logs.ts';

const MB = 1024 * 1024;
export const CHUNK_BYTES = 4 * MB;
export const MAX_LINE_BYTES = 20 * MB;
export const MAX_THREAD_BYTES = 4 * MB;
export const MAX_THREAD_RECORDS = 20_000;
const SCAN_BYTES = MB;
const NEWLINE = 0x0a;
const EMPTY = Buffer.alloc(0);

export interface Cursor {
  log: PushLog;
  remote: string | null;
  from: number;
  readerState: ReaderState;
  parserVersion: number;
  done: boolean;
}

export interface Step {
  cursor: Cursor;
  thread: BatchThread;
  parserVersion: number;
  end: number;
  bytes: number;
  records: number;
  skipsLine: boolean;
}

type Reader = (from: number, bytes: Buffer, state: unknown) => ReadResult;
type Read = Extract<ReadResult, { status: 'read' }>;

async function metaOf(log: PushLog): Promise<SubAgentMeta | undefined> {
  const metaPath = log.file.subAgent?.metaPath;
  if (metaPath === undefined) return undefined;
  const text = await readFile(metaPath, 'utf8').catch(() => undefined);
  return text === undefined ? undefined : parseSubAgentMeta(text);
}

async function readerOf(log: PushLog): Promise<Reader> {
  const identity = { sessionId: log.sessionId, subAgentId: log.subAgentId };
  if (log.agent === 'codex') {
    const cwd = log.file.codex?.cwd ?? null;
    return (from, bytes, readerState) =>
      readCodexLog({
        bytes,
        from,
        readerState,
        home: log.home,
        log: { ...identity, cwd },
      });
  }
  const meta = await metaOf(log);
  return (from, bytes, readerState) =>
    readClaudeCodeLog({
      bytes,
      from,
      readerState,
      home: log.home,
      log: identity,
      meta,
    });
}

function batchFrictions(frictions: readonly ReaderFriction[]): BatchFriction[] {
  return frictions.flatMap((friction) => {
    const parsed = frictionSchema.safeParse(friction);
    return parsed.success ? [parsed.data] : [];
  });
}

function recordsOf(thread: BatchThread): number {
  return (
    thread.apiCalls.length +
    thread.skillLaunches.length +
    thread.prompts.length +
    thread.closingLines.length +
    thread.frictions.length
  );
}

function stepOf(cursor: Cursor, read: Read, end: number): Step {
  const thread: BatchThread = {
    ...read.thread,
    remote: cursor.remote,
    readTo: read.readTo,
    readerState: read.readerState,
    frictions: batchFrictions(read.frictions),
  };
  return {
    cursor,
    thread,
    parserVersion: cursor.from === 0 ? PARSER_VERSION : cursor.parserVersion,
    end,
    bytes: Buffer.byteLength(JSON.stringify(thread), 'utf8'),
    records: recordsOf(thread),
    skipsLine: false,
  };
}

async function lineEndOf(
  log: PushLog,
  from: number,
): Promise<number | undefined> {
  for (let start = from; start < log.size; start += SCAN_BYTES) {
    const part = await readRange(
      log.path,
      start,
      Math.min(log.size, start + SCAN_BYTES),
    );
    const index = part.indexOf(NEWLINE);
    if (index !== -1) return start + index + 1;
  }
  return undefined;
}

function skipStep(
  cursor: Cursor,
  reader: Reader,
  lineEnd: number,
): Step | undefined {
  const empty = reader(cursor.from, EMPTY, cursor.readerState);
  if (empty.status !== 'read') return undefined;
  const step = stepOf(cursor, { ...empty, readTo: lineEnd }, lineEnd);
  return { ...step, skipsLine: true };
}

function smallerSpan(step: Step, bytes: Buffer): number | undefined {
  if (step.bytes <= MAX_THREAD_BYTES && step.records <= MAX_THREAD_RECORDS) {
    return undefined;
  }
  const half = Math.floor((step.thread.readTo - step.thread.from) / 2);
  return half < bytes.indexOf(NEWLINE) + 1 ? undefined : half;
}

function restartCursor(cursor: Cursor): void {
  Object.assign(cursor, {
    from: 0,
    readerState: null,
    parserVersion: PARSER_VERSION,
  });
}

async function longLine(
  cursor: Cursor,
  reader: Reader,
): Promise<Step | number | undefined> {
  const lineEnd = await lineEndOf(cursor.log, cursor.from);
  if (lineEnd === undefined) return undefined;
  if (lineEnd - cursor.from > MAX_LINE_BYTES) {
    return skipStep(cursor, reader, lineEnd);
  }
  return lineEnd - cursor.from;
}

async function attempt(
  cursor: Cursor,
  reader: Reader,
  span: number,
): Promise<Step | number | undefined> {
  const { from, log } = cursor;
  if (from >= log.size) return undefined;
  const end = Math.min(log.size, from + span);
  const bytes = await readRange(log.path, from, end);
  const result = reader(from, bytes, from === 0 ? null : cursor.readerState);
  if (result.status === 'restart') {
    if (from === 0) return undefined;
    restartCursor(cursor);
    return CHUNK_BYTES;
  }
  if (result.readTo === from) {
    return end >= log.size ? undefined : longLine(cursor, reader);
  }
  const step = stepOf(cursor, result, end);
  return smallerSpan(step, bytes) ?? step;
}

export async function nextStep(cursor: Cursor): Promise<Step | undefined> {
  const reader = await readerOf(cursor.log);
  let found = await attempt(cursor, reader, CHUNK_BYTES);
  while (typeof found === 'number') {
    found = await attempt(cursor, reader, found);
  }
  return found;
}
