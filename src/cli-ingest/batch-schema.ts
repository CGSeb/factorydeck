import { z } from 'zod';
import { CLOSING_LINE_MAX_LENGTH } from '../ingest/records.ts';
import {
  AGENTS,
  type Batch,
  type BatchThread,
  MAX_READER_STATE_BYTES,
  type ReaderState,
  fileKeyOf,
} from './batch.ts';
import { NUL_CHARACTER, frictionSchema, text } from './friction-schema.ts';

export {
  AGENTS,
  type Agent,
  type Batch,
  type BatchApiCall,
  type BatchCounts,
  type BatchFriction,
  type BatchThread,
  MAIN_THREAD,
  MAX_READER_STATE_BYTES,
  PARSER_VERSION,
  type ReaderState,
  fileKeyOf,
} from './batch.ts';

export const MB = 1024 * 1024;
export const MAX_BATCH_BYTES = 5 * MB;
export const MAX_DECOMPRESSED_BYTES = 20 * MB;
export const MAX_THREADS = 2000;
export const MAX_RECORDS = 20_000;
export const MAX_ID_LENGTH = 200;
export const MAX_PARSER_VERSION = 2_147_483_647;
export const UPDATE_SERVER = 'Update the server';
export const PARSER_TOO_OLD = 'Parser too old, update the CLI';

const id = text()
  .min(1, 'Id is empty')
  .max(MAX_ID_LENGTH, `Id is over ${MAX_ID_LENGTH} characters`)
  .refine((value) => !value.includes('/'), 'Id contains /');

export function isFileKey(value: string): boolean {
  const [agent = '', sessionId, thread, ...rest] = value.split('/');
  return (
    rest.length === 0 &&
    (AGENTS as readonly string[]).includes(agent) &&
    id.safeParse(sessionId).success &&
    id.safeParse(thread).success
  );
}

const LONE_SURROGATE = /\p{Cs}/u;

function jsonbTextError(text: string): string | undefined {
  if (text.includes('\0')) return NUL_CHARACTER;
  return LONE_SURROGATE.test(text) ? 'Text is not valid Unicode' : undefined;
}

function unstorableInJsonb(value: unknown): string | undefined {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const item = pending.pop();
    const error = typeof item === 'string' ? jsonbTextError(item) : undefined;
    if (error !== undefined) return error;
    if (typeof item === 'object' && item !== null) {
      const entries: [string, unknown][] = Object.entries(item);
      pending.push(...entries.flat());
    }
  }
  return undefined;
}

function serialised(value: unknown): string | undefined {
  try {
    const text: unknown = JSON.stringify(value);
    return typeof text === 'string' ? text : undefined;
  } catch {
    return undefined;
  }
}

const readerStateSchema = z
  .custom<ReaderState>(
    (value) => value !== undefined,
    'Expected a JSON value, null allowed',
  )
  .superRefine((value, context) => {
    const json = serialised(value);
    if (json === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'readerState cannot be serialised as JSON',
      });
    } else if (
      new TextEncoder().encode(json).byteLength > MAX_READER_STATE_BYTES
    ) {
      context.addIssue({
        code: 'custom',
        message: `readerState is over ${MAX_READER_STATE_BYTES} bytes`,
      });
    } else {
      const message = unstorableInJsonb(value);
      if (message !== undefined) context.addIssue({ code: 'custom', message });
    }
  });

const whole = z.number().int().nonnegative();
const time = z.iso.datetime({
  offset: true,
  message: 'Expected an ISO 8601 time with an offset',
});

const apiCallSchema = z.object({
  requestKey: text()
    .min(1, 'Record key is empty')
    .max(MAX_ID_LENGTH, `Record key is over ${MAX_ID_LENGTH} characters`),
  at: time,
  model: text(),
  inputTokens: whole,
  cacheWriteTokens: whole,
  cacheReadTokens: whole,
  outputTokens: whole,
});

const recordId = text()
  .min(1, 'Record id is empty')
  .max(MAX_ID_LENGTH, `Record id is over ${MAX_ID_LENGTH} characters`);

const skillLaunchSchema = z.object({
  recordId,
  at: time,
  skill: text()
    .min(1, 'Skill is empty')
    .max(MAX_ID_LENGTH, `Skill is over ${MAX_ID_LENGTH} characters`),
  subAgentId: id.nullable().optional(),
});

const promptSchema = z.object({
  recordId,
  at: time,
  promptId: text()
    .max(MAX_ID_LENGTH, `Prompt id is over ${MAX_ID_LENGTH} characters`)
    .nullable()
    .default(null),
  command: text().min(1, 'Command is empty').nullable().default(null),
});

const closingLineSchema = z.object({
  recordId,
  at: time,
  position: whole,
  line: text()
    .min(1, 'Line is empty')
    .max(
      CLOSING_LINE_MAX_LENGTH,
      `Line is over ${CLOSING_LINE_MAX_LENGTH} characters`,
    ),
});

const sessionFieldsSchema = z.object({
  cwd: text().nullable().default(null),
  gitBranch: text().default(''),
  gitBranches: z.array(text()).default([]),
  title: text().default(''),
  firstAt: time.nullable().default(null),
  lastAt: time.nullable().default(null),
  turnEnded: z.boolean().default(false),
});

const subAgentFieldsSchema = z.object({
  toolUseId: text().default(''),
  agentType: text().default(''),
  description: text().default(''),
  model: text().default(''),
  cwd: text().nullable().default(null),
  gitBranch: text().default(''),
  firstAt: time.nullable().default(null),
  lastAt: time.nullable().default(null),
});

const threadSchema = z
  .object({
    fileKey: text(),
    agent: z.enum(AGENTS),
    sessionId: id,
    subAgentId: id.nullable().default(null),
    remote: text().nullable().default(null),
    from: whole,
    readTo: whole,
    readerState: readerStateSchema,
    session: sessionFieldsSchema.optional(),
    subAgent: subAgentFieldsSchema.optional(),
    apiCalls: z.array(apiCallSchema).default([]),
    skillLaunches: z.array(skillLaunchSchema).default([]),
    prompts: z.array(promptSchema).default([]),
    closingLines: z.array(closingLineSchema).default([]),
    frictions: z.array(frictionSchema).default([]),
  })
  .superRefine((thread, context) => {
    const expected = fileKeyOf(
      thread.agent,
      thread.sessionId,
      thread.subAgentId,
    );
    if (thread.fileKey !== expected) {
      context.addIssue({
        code: 'custom',
        path: ['fileKey'],
        message: `Expected fileKey ${expected}`,
      });
    }
    if (thread.readTo < thread.from) {
      context.addIssue({
        code: 'custom',
        path: ['readTo'],
        message: 'readTo is below from',
      });
    }
    if (thread.subAgentId === null && thread.session === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['session'],
        message: 'A session log needs its session fields',
      });
    }
    if (thread.subAgentId !== null && thread.subAgent === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['subAgent'],
        message: 'A sub-agent log needs its sub-agent fields',
      });
    }
    if (thread.subAgentId !== null) {
      for (const field of ['prompts', 'closingLines'] as const) {
        if (thread[field].length > 0) {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: `A sub-agent log has no ${field === 'prompts' ? 'prompts' : 'closing lines'}`,
          });
        }
      }
    }
    thread.skillLaunches.forEach((launch, index) => {
      if (
        launch.subAgentId !== undefined &&
        launch.subAgentId !== thread.subAgentId
      ) {
        context.addIssue({
          code: 'custom',
          path: ['skillLaunches', index, 'subAgentId'],
          message: 'Expected the subAgentId of the thread',
        });
      }
    });
  });

export const batchSchema = z
  .object({
    parserVersion: z.number().int().positive().max(MAX_PARSER_VERSION),
    threads: z.array(threadSchema),
  })
  .superRefine(({ threads }, context) => {
    const seen = new Set<string>();
    threads.forEach((thread, index) => {
      if (seen.has(thread.fileKey)) {
        context.addIssue({
          code: 'custom',
          path: ['threads', index, 'fileKey'],
          message: `fileKey ${thread.fileKey} is sent twice`,
        });
      }
      seen.add(thread.fileKey);
    });
  });

export type BatchInput = z.input<typeof batchSchema>;

type Assignable<T extends U, U> = T;
type ParsedBatch = z.infer<typeof batchSchema>;
export type _ParsedIsPlain = Assignable<ParsedBatch, Batch>;
export type _PlainIsParsed = Assignable<Batch, ParsedBatch>;

function recordsOf(thread: BatchThread): number {
  return (
    thread.apiCalls.length +
    thread.skillLaunches.length +
    thread.prompts.length +
    thread.closingLines.length +
    thread.frictions.length
  );
}

export type BatchLimit = 'body' | 'decompressed' | 'threads' | 'records';

export type BatchCheck =
  | { status: 'ok'; batch: Batch }
  | { status: 'invalid'; error: string; path: string }
  | { status: 'too-large'; limit: BatchLimit };

export function firstIssue(
  error: z.ZodError,
  fallback: string,
): { status: 'invalid'; error: string; path: string } {
  const [issue] = error.issues;
  return {
    status: 'invalid',
    error: issue?.message ?? fallback,
    path: issue?.path.map(String).join('.') ?? '',
  };
}

export function checkBatch(value: unknown): BatchCheck {
  const parsed = batchSchema.safeParse(value);
  if (!parsed.success) return firstIssue(parsed.error, 'Invalid batch');
  const { threads } = parsed.data;
  if (threads.length > MAX_THREADS) {
    return { status: 'too-large', limit: 'threads' };
  }
  const records = threads.reduce(
    (total, thread) => total + recordsOf(thread),
    0,
  );
  if (records > MAX_RECORDS) return { status: 'too-large', limit: 'records' };
  return { status: 'ok', batch: parsed.data };
}
