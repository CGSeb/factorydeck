import { z } from 'zod';
import {
  COMPACTION_TRIGGERS,
  NO_FRICTION_FIELDS,
  TOOL_ERROR_CATEGORIES,
} from '../ingest/frictions.ts';
import { MAX_DETAIL_HEAD_LENGTH, MAX_DETAIL_TEXT_LENGTH } from './batch.ts';

export const MAX_RECORD_ID_LENGTH = 200;

const COMMAND_HASH = /^[0-9a-f]{64}$/;

const whole = z.number().int().nonnegative();
const time = z.iso.datetime({
  offset: true,
  message: 'Expected an ISO 8601 time with an offset',
});

export const NUL_CHARACTER = 'Text holds a NUL character';

export function text(): z.ZodString {
  return z.string().refine((value) => !value.includes('\0'), NUL_CHARACTER);
}

const recordId = text()
  .min(1, 'Record id is empty')
  .max(
    MAX_RECORD_ID_LENGTH,
    `Record id is over ${MAX_RECORD_ID_LENGTH} characters`,
  );

function notFor(kind: string) {
  return z.null({ message: `Field does not apply to a ${kind}` }).optional();
}

function detailText(max: number) {
  return z
    .string()
    .max(max, `Text is over ${max} characters`)
    .refine((value) => !value.includes('\0'), NUL_CHARACTER);
}

const head = detailText(MAX_DETAIL_HEAD_LENGTH);
const fullText = detailText(MAX_DETAIL_TEXT_LENGTH);

const toolErrorDetailsSchema = z.object({
  shell: z.boolean(),
  input: head,
  output: fullText,
  outputHead: head.nullable(),
});

const stopBlockedDetailsSchema = z.object({
  message: fullText,
  messageHead: head,
});

const base = {
  recordId,
  position: whole,
  at: time,
};

const toolErrorSchema = z.object({
  ...base,
  kind: z.literal('tool-error'),
  tool: text().min(1, 'Tool is empty'),
  category: z.enum(TOOL_ERROR_CATEGORIES),
  program: text().nullable().default(null),
  exitCode: z.number().int().nullable().default(null),
  commandHash: z
    .string()
    .regex(COMMAND_HASH, 'Expected a SHA-256 hash in lower-case hex')
    .nullable()
    .default(null),
  details: toolErrorDetailsSchema.nullable().optional(),
  hookCommand: notFor('tool-error'),
  trigger: notFor('tool-error'),
  preTokens: notFor('tool-error'),
  postTokens: notFor('tool-error'),
});

const stopBlockedSchema = z.object({
  ...base,
  kind: z.literal('stop-blocked'),
  hookCommand: text(),
  details: stopBlockedDetailsSchema.nullable().optional(),
  tool: notFor('stop-blocked'),
  category: notFor('stop-blocked'),
  program: notFor('stop-blocked'),
  exitCode: notFor('stop-blocked'),
  commandHash: notFor('stop-blocked'),
  trigger: notFor('stop-blocked'),
  preTokens: notFor('stop-blocked'),
  postTokens: notFor('stop-blocked'),
});

const compactionSchema = z.object({
  ...base,
  kind: z.literal('compaction'),
  trigger: z.enum(COMPACTION_TRIGGERS).nullable().default(null),
  preTokens: whole.nullable().default(null),
  postTokens: whole.nullable().default(null),
  tool: notFor('compaction'),
  category: notFor('compaction'),
  program: notFor('compaction'),
  exitCode: notFor('compaction'),
  commandHash: notFor('compaction'),
  hookCommand: notFor('compaction'),
  details: notFor('compaction'),
});

export const frictionSchema = z.discriminatedUnion('kind', [
  toolErrorSchema,
  stopBlockedSchema,
  compactionSchema,
]);

export type BatchFriction = z.infer<typeof frictionSchema>;
export type BatchToolError = z.infer<typeof toolErrorSchema>;
export type BatchStopBlocked = z.infer<typeof stopBlockedSchema>;
export type BatchCompaction = z.infer<typeof compactionSchema>;
export type BatchToolErrorDetails = z.infer<typeof toolErrorDetailsSchema>;
export type BatchStopBlockedDetails = z.infer<typeof stopBlockedDetailsSchema>;

export interface FrictionDetailColumns {
  shell: boolean | null;
  input: string | null;
  output: string;
  outputHead: string | null;
}

export function frictionDetailColumns(
  item: BatchFriction,
): FrictionDetailColumns | undefined {
  switch (item.kind) {
    case 'tool-error':
      return item.details == null ? undefined : toolErrorDetail(item.details);
    case 'stop-blocked':
      return item.details == null ? undefined : stopBlockedDetail(item.details);
    case 'compaction':
      return undefined;
  }
}

function toolErrorDetail(
  details: BatchToolErrorDetails,
): FrictionDetailColumns {
  return {
    shell: details.shell,
    input: details.input,
    output: details.output,
    outputHead: details.outputHead,
  };
}

function stopBlockedDetail(
  details: BatchStopBlockedDetails,
): FrictionDetailColumns {
  return {
    shell: null,
    input: null,
    output: details.message,
    outputHead: details.messageHead,
  };
}

export interface FrictionColumns {
  recordUuid: string;
  position: number;
  at: Date;
  kind: BatchFriction['kind'];
  tool: string | null;
  category: string | null;
  program: string | null;
  exitCode: number | null;
  commandHash: string | null;
  hookCommand: string | null;
  trigger: string | null;
  preTokens: number | null;
  postTokens: number | null;
}

export function frictionColumns(item: BatchFriction): FrictionColumns {
  const common = {
    ...NO_FRICTION_FIELDS,
    recordUuid: item.recordId,
    position: item.position,
    at: new Date(item.at),
    kind: item.kind,
  };
  switch (item.kind) {
    case 'tool-error':
      return {
        ...common,
        tool: item.tool,
        category: item.category,
        program: item.program,
        exitCode: item.exitCode,
        commandHash: item.commandHash,
      };
    case 'stop-blocked':
      return { ...common, hookCommand: item.hookCommand };
    case 'compaction':
      return {
        ...common,
        trigger: item.trigger,
        preTokens: item.preTokens,
        postTokens: item.postTokens,
      };
  }
}
