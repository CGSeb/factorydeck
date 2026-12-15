import { and, eq, inArray, max } from 'drizzle-orm';
import { z } from 'zod';
import { jobEvent, jobRun, runner } from '../db/schema.ts';
import type { Transaction } from '../db/transaction.ts';
import { type RunnerOwner, ownedBy } from './runner-owner.ts';

export const EVENT_KINDS = [
  'text',
  'action',
  'failure',
  'notice',
  'summary',
] as const;
export const MAX_EVENTS = 128;
export const MAX_BATCH_BYTES = 409_600;
export const RECORDING_CAP_BYTES = 5_242_880;
export const RECORDING_STOPPED =
  'Recording stopped after 5 MB. The run goes on.';
const MAX_MESSAGE = 4000;
const MAX_SEQUENCE = 2_147_483_647;

const eventSchema = z.object({
  sequence: z.number().int().min(1).max(MAX_SEQUENCE),
  time: z.iso.datetime({ offset: true }),
  kind: z.enum(EVENT_KINDS),
  message: z
    .string()
    .max(MAX_MESSAGE)
    .refine((message) => !message.includes('\0')),
});

export interface RunEvent {
  sequence: number;
  time: Date;
  kind: string;
  message: string;
}

export type CheckedEvents =
  | { status: 'ok'; events: RunEvent[] }
  | { status: 'too-large'; limit: 'events' | 'bytes' }
  | { status: 'invalid' };

export function checkEvents(
  body: Record<string, unknown>,
  bytes: number,
): CheckedEvents {
  const { events } = body;
  if (Array.isArray(events) && events.length > MAX_EVENTS) {
    return { status: 'too-large', limit: 'events' };
  }
  if (bytes > MAX_BATCH_BYTES) return { status: 'too-large', limit: 'bytes' };
  const parsed = z.array(eventSchema).safeParse(events);
  if (!parsed.success) return { status: 'invalid' };
  const checked: RunEvent[] = [];
  for (const event of parsed.data) {
    const previous = checked.at(-1);
    if (previous !== undefined && event.sequence <= previous.sequence) {
      return { status: 'invalid' };
    }
    checked.push({ ...event, time: new Date(event.time) });
  }
  return { status: 'ok', events: checked };
}

export type OwnedRun =
  | {
      status: 'found';
      id: number;
      recordedBytes: number;
      recordingStopped: boolean;
    }
  | { status: 'not-found' }
  | { status: 'ended'; outcome: string | null; exitCode: number | null };

export async function lockOwnedRun(
  tx: Transaction,
  owner: RunnerOwner,
  runId: number | undefined,
): Promise<OwnedRun> {
  if (runId === undefined) return { status: 'not-found' };
  const [found] = await tx
    .select({
      id: jobRun.id,
      endedAt: jobRun.endedAt,
      outcome: jobRun.outcome,
      exitCode: jobRun.exitCode,
      recordedBytes: jobRun.recordedBytes,
      recordingStopped: jobRun.recordingStopped,
    })
    .from(jobRun)
    .innerJoin(runner, eq(runner.id, jobRun.runnerId))
    .where(and(eq(jobRun.id, runId), ownedBy(owner)))
    .for('update', { of: jobRun });
  if (found === undefined) return { status: 'not-found' };
  if (found.endedAt !== null) {
    return {
      status: 'ended',
      outcome: found.outcome,
      exitCode: found.exitCode,
    };
  }
  return {
    status: 'found',
    id: found.id,
    recordedBytes: found.recordedBytes,
    recordingStopped: found.recordingStopped,
  };
}

export type EventsResult =
  | { status: 'stored'; cursor: number }
  | { status: 'not-found' }
  | { status: 'ended' }
  | { status: 'too-large'; limit: 'events' | 'bytes' }
  | { status: 'invalid' }
  | { status: 'differs'; sequence: number }
  | { status: 'gap'; cursor: number };

function messageBytes(message: string): number {
  return Buffer.byteLength(message, 'utf8');
}

async function storedCursor(tx: Transaction, runId: number): Promise<number> {
  const [row] = await tx
    .select({ cursor: max(jobEvent.sequence) })
    .from(jobEvent)
    .where(eq(jobEvent.runId, runId));
  return row?.cursor ?? 0;
}

async function storedOf(
  tx: Transaction,
  runId: number,
  sequences: number[],
): Promise<Map<number, { kind: string; message: string }>> {
  if (sequences.length === 0) return new Map();
  const rows = await tx
    .select({
      sequence: jobEvent.sequence,
      kind: jobEvent.kind,
      message: jobEvent.message,
    })
    .from(jobEvent)
    .where(
      and(eq(jobEvent.runId, runId), inArray(jobEvent.sequence, sequences)),
    );
  return new Map(rows.map((row) => [row.sequence, row]));
}

interface Recording {
  cursor: number;
  bytes: number;
  stopped: boolean;
  added: RunEvent[];
}

function record(
  recording: Recording,
  event: RunEvent,
  stored: Map<number, { kind: string; message: string }>,
): EventsResult | undefined {
  if (event.sequence <= recording.cursor) {
    const same = stored.get(event.sequence);
    if (
      same === undefined ||
      same.kind !== event.kind ||
      same.message !== event.message
    ) {
      return { status: 'differs', sequence: event.sequence };
    }
    return undefined;
  }
  if (event.sequence !== recording.cursor + 1) {
    return { status: 'gap', cursor: recording.cursor };
  }
  const bytes = messageBytes(event.message);
  if (recording.bytes + bytes <= RECORDING_CAP_BYTES) {
    recording.added.push(event);
    recording.bytes += bytes;
  } else {
    recording.added.push({
      ...event,
      kind: 'notice',
      message: RECORDING_STOPPED,
    });
    recording.bytes += messageBytes(RECORDING_STOPPED);
    recording.stopped = true;
  }
  recording.cursor = event.sequence;
  return undefined;
}

async function saveRecording(
  tx: Transaction,
  runId: number,
  recording: Recording,
): Promise<void> {
  if (recording.added.length === 0) return;
  await tx
    .insert(jobEvent)
    .values(recording.added.map((event) => ({ runId, ...event })));
  await tx
    .update(jobRun)
    .set({
      recordedBytes: recording.bytes,
      recordingStopped: recording.stopped,
    })
    .where(eq(jobRun.id, runId));
}

async function recordBatch(
  tx: Transaction,
  run: { id: number; recordedBytes: number },
  events: RunEvent[],
): Promise<EventsResult> {
  const cursor = await storedCursor(tx, run.id);
  const stored = await storedOf(
    tx,
    run.id,
    events
      .filter((event) => event.sequence <= cursor)
      .map((event) => event.sequence),
  );
  const recording: Recording = {
    cursor,
    bytes: run.recordedBytes,
    stopped: false,
    added: [],
  };
  for (const event of events) {
    const refused = record(recording, event, stored);
    if (refused?.status === 'gap') return { status: 'gap', cursor };
    if (refused !== undefined) return refused;
    if (recording.stopped) break;
  }
  await saveRecording(tx, run.id, recording);
  const lastSent = events.at(-1)?.sequence ?? 0;
  return {
    status: 'stored',
    cursor: recording.stopped
      ? Math.max(recording.cursor, lastSent)
      : recording.cursor,
  };
}

export async function storeEvents(
  tx: Transaction,
  owner: RunnerOwner,
  runId: number | undefined,
  checked: CheckedEvents,
): Promise<EventsResult> {
  const owned = await lockOwnedRun(tx, owner, runId);
  if (owned.status === 'not-found') return owned;
  if (owned.status === 'ended') return { status: 'ended' };
  if (checked.status !== 'ok') return checked;
  const { events } = checked;
  if (!owned.recordingStopped) return recordBatch(tx, owned, events);
  const cursor = await storedCursor(tx, owned.id);
  return {
    status: 'stored',
    cursor: Math.max(cursor, events.at(-1)?.sequence ?? 0),
  };
}
