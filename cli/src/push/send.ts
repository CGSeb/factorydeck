import { z } from 'zod';
import {
  PARSER_VERSION,
  type ReaderState,
  isReaderState,
} from '../../../src/cli-ingest/batch.ts';
import {
  PARSER_TOO_OLD,
  UPDATE_SERVER,
} from '../../../src/cli-ingest/batch-schema.ts';
import {
  MAX_OFFSET_KEYS,
  OFFSET_MISMATCH,
  type StoredOffset,
} from '../../../src/cli-ingest/offsets-schema.ts';
import type { Context } from '../context.ts';
import { type Answer, errorOf, request, runnerHeader } from '../http.ts';

export type Failure =
  | { kind: 'unreachable' }
  | { kind: 'token' }
  | { kind: 'paused' }
  | { kind: 'too-old' }
  | { kind: 'refused'; error: string; status: number };

export type Sent =
  | { kind: 'ok'; apiCalls: number }
  | { kind: 'mismatch'; fileKeys: string[] }
  | Failure;

export type Offsets =
  { kind: 'ok'; offsets: Map<string, StoredOffset | null> } | Failure;

export interface Server {
  origin: string;
  token: string;
  runner?: string | undefined;
  context: Context;
}

const whole = z.number().int().min(0);

const storedSchema = z.object({
  readTo: whole,
  parserVersion: z.number().int().min(1),
  readerState: z.custom<ReaderState>(isReaderState),
});

const offsetsSchema = z.object({
  offsets: z.record(z.string(), storedSchema.nullable()),
});

const countsSchema = z.object({ apiCalls: whole });

const mismatchSchema = z.object({
  error: z.literal(OFFSET_MISMATCH),
  mismatches: z.array(z.object({ fileKey: z.string() })),
});

const versionSchema = z.object({ parserVersion: z.number().int().min(1) });

const UNEXPECTED = 'Unexpected answer';

function failureOf(answer: Answer): Failure {
  if (!answer.reached || answer.status === 503) return { kind: 'unreachable' };
  if (answer.status === 401) return { kind: 'token' };
  return {
    kind: 'refused',
    error: errorOf(answer.body) ?? UNEXPECTED,
    status: answer.status,
  };
}

async function postBatch(server: Server, body: Buffer): Promise<Answer> {
  try {
    const response = await server.context.fetch(
      `${server.origin}/api/cli/ingest`,
      {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'content-encoding': 'gzip',
          authorization: `Bearer ${server.token}`,
          ...runnerHeader(server.runner),
        },
        body: new Uint8Array(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(server.context.uploadTimeoutMs),
      },
    );
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    return { reached: true, status: response.status, body: parsed };
  } catch {
    return { reached: false };
  }
}

export async function sendBatch(server: Server, body: Buffer): Promise<Sent> {
  const answer = await postBatch(server, body);
  if (answer.reached && answer.status === 200) {
    const counts = countsSchema.safeParse(answer.body);
    return counts.success
      ? { kind: 'ok', apiCalls: counts.data.apiCalls }
      : { kind: 'refused', error: UNEXPECTED, status: 200 };
  }
  if (answer.reached && answer.status === 409) {
    const mismatch = mismatchSchema.safeParse(answer.body);
    if (mismatch.success) {
      return {
        kind: 'mismatch',
        fileKeys: mismatch.data.mismatches.map((item) => item.fileKey),
      };
    }
    const error = errorOf(answer.body);
    if (error === UPDATE_SERVER) return { kind: 'paused' };
    if (error === PARSER_TOO_OLD) return { kind: 'too-old' };
  }
  return failureOf(answer);
}

async function askOnce(server: Server, fileKeys: string[]): Promise<Offsets> {
  const { context } = server;
  const answer = await request(
    { fetch: context.fetch, timeoutMs: context.uploadTimeoutMs },
    `${server.origin}/api/cli/ingest/offsets`,
    {
      method: 'POST',
      body: { fileKeys },
      token: server.token,
      runner: server.runner,
    },
  );
  if (!answer.reached || answer.status !== 200) return failureOf(answer);
  const parsed = offsetsSchema.safeParse(answer.body);
  if (!parsed.success) {
    return { kind: 'refused', error: UNEXPECTED, status: 200 };
  }
  const offsets = new Map(
    fileKeys.map((key) => [key, parsed.data.offsets[key] ?? null]),
  );
  return { kind: 'ok', offsets };
}

export async function askOffsets(
  server: Server,
  fileKeys: readonly string[],
): Promise<Offsets> {
  const offsets = new Map<string, StoredOffset | null>();
  for (let start = 0; start < fileKeys.length; start += MAX_OFFSET_KEYS) {
    const part = await askOnce(
      server,
      fileKeys.slice(start, start + MAX_OFFSET_KEYS),
    );
    if (part.kind !== 'ok') return part;
    for (const [key, value] of part.offsets) offsets.set(key, value);
  }
  return { kind: 'ok', offsets };
}

export async function checkVersion(
  server: Server,
): Promise<Failure | undefined> {
  const { context } = server;
  const answer = await request(context, `${server.origin}/api/cli/version`, {
    method: 'GET',
    token: server.token,
    runner: server.runner,
  });
  if (answer.reached && answer.status === 404) return { kind: 'paused' };
  if (!answer.reached || answer.status !== 200) return failureOf(answer);
  const parsed = versionSchema.safeParse(answer.body);
  if (!parsed.success) {
    return { kind: 'refused', error: UNEXPECTED, status: 200 };
  }
  return parsed.data.parserVersion < PARSER_VERSION
    ? { kind: 'paused' }
    : undefined;
}
