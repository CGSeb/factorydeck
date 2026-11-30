import { PARSER_VERSION } from '../../../src/cli-ingest/batch.ts';
import type { StoredOffset } from '../../../src/cli-ingest/offsets-schema.ts';
import { type BuiltBatch, collectSteps, packBatch } from './batches.ts';
import type { PushLog } from './logs.ts';
import type { Cursor } from './read-log.ts';
import {
  type Failure,
  type Server,
  askOffsets,
  checkVersion,
  sendBatch,
} from './send.ts';
import type { LogEntry } from './state.ts';

export const LOGS_PER_ROUND = 5000;

export interface ServerLog {
  log: PushLog;
  remote: string | null;
}

export type PushFailure = Failure | { kind: 'mismatch' };

export interface ServerResult {
  sessions: Set<string>;
  apiCalls: number;
  frictions: number;
  resent: Set<string>;
  skippedLines: Set<string>;
  batches: number;
  failure: PushFailure | undefined;
}

interface Round {
  server: Server;
  entries: Record<string, LogEntry>;
  result: ServerResult;
  resending: Set<string>;
  save: () => Promise<void>;
}

function needsAsking(entry: LogEntry | undefined, size: number): boolean {
  return (
    entry === undefined ||
    entry.size !== size ||
    entry.parserVersion < PARSER_VERSION
  );
}

function place(
  round: Round,
  cursor: Cursor,
  stored: StoredOffset | null,
): void {
  const older = stored !== null && stored.parserVersion < PARSER_VERSION;
  if (older) round.resending.add(cursor.log.fileKey);
  const fromStart = stored === null || older || cursor.log.size < stored.readTo;
  Object.assign(cursor, {
    done: false,
    from: fromStart ? 0 : stored.readTo,
    readerState: fromStart ? null : stored.readerState,
    parserVersion: fromStart ? PARSER_VERSION : stored.parserVersion,
  });
}

function cursorOf(
  round: Round,
  item: ServerLog,
  stored: StoredOffset | null,
): Cursor {
  const cursor: Cursor = {
    log: item.log,
    remote: item.remote,
    from: 0,
    readerState: null,
    parserVersion: PARSER_VERSION,
    done: false,
  };
  place(round, cursor, stored);
  return cursor;
}

function remember(round: Round, cursor: Cursor, size: number): void {
  round.entries[cursor.log.fileKey] = {
    readTo: cursor.from,
    readerState: cursor.readerState,
    parserVersion: cursor.parserVersion,
    size,
  };
}

function accept(round: Round, batch: BuiltBatch, apiCalls: number): void {
  const { result } = round;
  for (const step of batch.steps) {
    const { cursor, thread } = step;
    cursor.from = thread.readTo;
    cursor.readerState = thread.readerState;
    cursor.parserVersion = step.parserVersion;
    cursor.done = step.end >= cursor.log.size;
    remember(round, cursor, cursor.done ? cursor.log.size : thread.readTo);
    result.sessions.add(`${thread.agent}/${thread.sessionId}`);
    result.frictions += thread.frictions.length;
    if (round.resending.has(cursor.log.fileKey)) {
      result.resent.add(cursor.log.fileKey);
    }
    if (step.skipsLine) {
      result.skippedLines.add(`${cursor.log.fileKey}:${thread.from}`);
    }
  }
  result.apiCalls += apiCalls;
  result.batches += 1;
}

async function replace(
  round: Round,
  cursors: readonly Cursor[],
  fileKeys: readonly string[],
): Promise<Failure | undefined> {
  const answer = await askOffsets(round.server, fileKeys);
  if (answer.kind !== 'ok') return answer;
  for (const cursor of cursors) {
    const stored = answer.offsets.get(cursor.log.fileKey);
    if (stored !== undefined) place(round, cursor, stored);
  }
  return undefined;
}

async function sendCursors(
  round: Round,
  cursors: readonly Cursor[],
): Promise<PushFailure | undefined> {
  let retried = false;
  for (;;) {
    const steps = await collectSteps(cursors, (cursor) =>
      remember(round, cursor, cursor.log.size),
    );
    if (steps.length === 0) return undefined;
    const batch = packBatch(steps);
    const sent = await sendBatch(round.server, batch.body);
    if (sent.kind === 'ok') {
      accept(round, batch, sent.apiCalls);
      await round.save();
      retried = false;
    } else if (sent.kind === 'mismatch' && !retried) {
      retried = true;
      const failure = await replace(round, cursors, sent.fileKeys);
      if (failure !== undefined) return failure;
    } else {
      return sent.kind === 'mismatch' ? { kind: 'mismatch' } : sent;
    }
  }
}

async function pushRound(
  round: Round,
  items: readonly ServerLog[],
): Promise<PushFailure | undefined> {
  const answer = await askOffsets(
    round.server,
    items.map((item) => item.log.fileKey),
  );
  if (answer.kind !== 'ok') return answer;
  const cursors = items.map((item) =>
    cursorOf(round, item, answer.offsets.get(item.log.fileKey) ?? null),
  );
  const failure = await sendCursors(round, cursors);
  await round.save();
  return failure;
}

export async function pushServer(
  server: Server,
  logs: readonly ServerLog[],
  entries: Record<string, LogEntry>,
  save: () => Promise<void>,
): Promise<ServerResult> {
  const result: ServerResult = {
    sessions: new Set(),
    apiCalls: 0,
    frictions: 0,
    resent: new Set(),
    skippedLines: new Set(),
    batches: 0,
    failure: undefined,
  };
  result.failure = await checkVersion(server);
  if (result.failure !== undefined) return result;
  const round: Round = {
    server,
    entries,
    result,
    resending: new Set(),
    save,
  };
  const asked = logs.filter(({ log }) =>
    needsAsking(entries[log.fileKey], log.size),
  );
  for (let start = 0; start < asked.length; start += LOGS_PER_ROUND) {
    result.failure = await pushRound(
      round,
      asked.slice(start, start + LOGS_PER_ROUND),
    );
    if (result.failure !== undefined) break;
  }
  return result;
}
