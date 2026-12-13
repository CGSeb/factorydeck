import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import {
  type ReaderState,
  isReaderState,
} from '../../../src/cli-ingest/batch.ts';
import { writeAtomically } from '../credentials.ts';

const whole = z.number().int().min(0);

const logEntrySchema = z.object({
  readTo: whole,
  readerState: z.custom<ReaderState>(isReaderState),
  parserVersion: z.number().int().min(1),
  size: whole,
});

const projectSchema = z.object({
  dashboardOrigin: z.string().nullable(),
  remote: z.string().nullable(),
});

const lastPushSchema = z.object({
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  exitCode: z.number().int().nullable(),
});

const stateSchema = z.object({
  version: z.literal(1),
  servers: z.record(z.string(), z.record(z.string(), logEntrySchema)),
  projects: z.record(z.string(), projectSchema),
  lastPush: lastPushSchema.nullable(),
  pendingSince: z.string().nullable().default(null),
});

export type LogEntry = z.infer<typeof logEntrySchema>;
export type ProjectEntry = z.infer<typeof projectSchema>;
export type PushState = z.infer<typeof stateSchema>;

export function emptyState(): PushState {
  return {
    version: 1,
    servers: {},
    projects: {},
    lastPush: null,
    pendingSince: null,
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function readState(file: string): Promise<PushState> {
  const text = await readFile(file, 'utf8').catch(() => undefined);
  if (text === undefined) return emptyState();
  const parsed = stateSchema.safeParse(parseJson(text));
  return parsed.success ? parsed.data : emptyState();
}

export function writeState(file: string, state: PushState): Promise<void> {
  return writeAtomically(file, `${JSON.stringify(state)}\n`);
}

export async function saveKeepingPending(
  file: string,
  state: PushState,
): Promise<void> {
  state.pendingSince ??= (await readState(file)).pendingSince;
  await writeState(file, state);
}

export async function markPending(file: string, time: string): Promise<void> {
  const state = await readState(file);
  if (state.pendingSince !== null) return;
  state.pendingSince = time;
  await writeState(file, state);
}

export function serverLogs(
  state: PushState,
  origin: string,
): Record<string, LogEntry> {
  const logs = state.servers[origin] ?? {};
  state.servers[origin] = logs;
  return logs;
}
