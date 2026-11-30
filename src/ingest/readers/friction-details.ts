import type {
  BatchStopBlockedDetails,
  BatchToolErrorDetails,
} from '../../cli-ingest/batch.ts';
import {
  callInputs,
  hookMessage,
  withoutErrorTag,
} from '../../frictions/claude-texts.ts';
import {
  codexCalls,
  resultOf,
  withoutOutputHeader,
} from '../../frictions/codex-results.ts';
import {
  cleanMessage,
  cleanOutput,
  cutInput,
  fullOutput,
  rawInputText,
  textHead,
} from '../../frictions/log-texts.ts';
import { CODEX_SHELL_TOOLS } from '../codex-format.ts';
import { recordUuidOf } from '../friction-rows.ts';
import { textAt } from '../codex-reading.ts';
import { SHELL_TOOLS, UNKNOWN_TOOL, toolErrorsOf } from '../frictions.ts';
import { maskCompactJsonSecrets, maskSecrets } from '../mask-secrets.ts';
import type { LogRecord } from '../records.ts';
import type { PendingCall, ReaderFriction } from './reader.ts';

export type FrictionDetails = BatchToolErrorDetails | BatchStopBlockedDetails;

interface ErrorSource {
  input: string | undefined;
  output: string;
}

interface DetailSources {
  errors: Map<string, ErrorSource>;
  stops: Map<string, string>;
}

type Records = readonly { record: LogRecord; offset: number }[];

export function maskedText(text: string, mask = maskSecrets): string {
  return mask(text).replaceAll('\0', '');
}

export function maskedInputText(
  input: unknown,
  shellCommand: string | undefined,
  home: string,
): string {
  const compactJson = shellCommand === undefined && typeof input !== 'string';
  const mask = compactJson ? maskCompactJsonSecrets : maskSecrets;
  return cutInput(maskedText(rawInputText(input, shellCommand), mask), home);
}

function keyOf(recordId: string, position: number): string {
  return `${String(position)}:${recordId}`;
}

function toolErrorDetails(
  source: ErrorSource | undefined,
  shell: boolean,
  home: string,
): BatchToolErrorDetails | null {
  if (source?.input === undefined) return null;
  const output = cleanOutput(source.output, home);
  return {
    shell,
    input: source.input,
    output: fullOutput(output),
    outputHead: shell ? null : textHead(output),
  };
}

function stopBlockedDetails(
  raw: string | undefined,
  home: string,
): BatchStopBlockedDetails | null {
  if (raw === undefined) return null;
  const message = cleanMessage(maskedText(raw), home);
  return { message: fullOutput(message), messageHead: textHead(message) };
}

function attach(
  frictions: readonly ReaderFriction[],
  sources: DetailSources,
  shellTools: ReadonlySet<string>,
  home: string,
): ReaderFriction[] {
  return frictions.map((friction) => {
    const key = keyOf(friction.recordId, friction.position);
    if (friction.kind === 'tool-error') {
      const shell = friction.tool !== null && shellTools.has(friction.tool);
      const details = toolErrorDetails(sources.errors.get(key), shell, home);
      return { ...friction, details };
    }
    if (friction.kind === 'stop-blocked') {
      return {
        ...friction,
        details: stopBlockedDetails(sources.stops.get(key), home),
      };
    }
    return friction;
  });
}

export function claudeCallInputs(
  records: Records,
  home: string,
): Map<string, string> {
  return new Map(
    records.flatMap(({ record }) => callInputs(record, home, maskedInputText)),
  );
}

function hookEntries(record: LogRecord): unknown[] {
  if (record.type !== 'system' || record['subtype'] !== 'stop_hook_summary') {
    return [];
  }
  const errors = record['hookErrors'];
  return Array.isArray(errors) ? errors : [];
}

export interface ClaudeDetailsInput {
  records: Records;
  from: number;
  home: string;
  inputs: ReadonlyMap<string, string>;
  earlier: readonly PendingCall[];
}

export function withClaudeDetails(
  frictions: readonly ReaderFriction[],
  { records, from, home, inputs, earlier }: ClaudeDetailsInput,
): ReaderFriction[] {
  const earlierInputs = new Map(earlier.map((call) => [call.id, call.input]));
  const sources: DetailSources = { errors: new Map(), stops: new Map() };
  for (const { record, offset } of records) {
    const recordId = recordUuidOf(record, from + offset);
    for (const error of toolErrorsOf(record)) {
      const key = keyOf(recordId, error.position);
      if (sources.errors.has(key)) continue;
      sources.errors.set(key, {
        input:
          inputs.get(error.toolUseId) ?? earlierInputs.get(error.toolUseId),
        output: withoutErrorTag(maskedText(error.text)),
      });
    }
    hookEntries(record).forEach((entry, position) => {
      const key = keyOf(recordId, position);
      if (!sources.stops.has(key)) sources.stops.set(key, hookMessage(entry));
    });
  }
  return attach(frictions, sources, SHELL_TOOLS, home);
}

export interface CodexDetailsInput {
  records: Records;
  from: number;
  home: string;
  earlier: readonly PendingCall[];
}

export interface CodexDetails {
  frictions: ReaderFriction[];
  inputs: ReadonlyMap<string, string>;
  customCalls: ReadonlyMap<string, string>;
  settled: ReadonlySet<string>;
}

function customCallOf(record: LogRecord): [string, string] | undefined {
  const payload = record['payload'];
  if (
    record.type !== 'response_item' ||
    textAt(payload, 'type') !== 'custom_tool_call'
  ) {
    return undefined;
  }
  const callId = textAt(payload, 'call_id');
  return callId === undefined
    ? undefined
    : [callId, textAt(payload, 'name') ?? UNKNOWN_TOOL];
}

function customOutputOf(record: LogRecord): string | undefined {
  const payload = record['payload'];
  return record.type === 'response_item' &&
    textAt(payload, 'type') === 'custom_tool_call_output'
    ? textAt(payload, 'call_id')
    : undefined;
}

function track(
  record: LogRecord,
  resultId: string | undefined,
  calls: { customCalls: Map<string, string>; settled: Set<string> },
): void {
  const custom = customCallOf(record);
  if (custom !== undefined) calls.customCalls.set(...custom);
  for (const id of [customOutputOf(record), resultId]) {
    if (id !== undefined) calls.settled.add(id);
  }
}

function callKeyOf(callId: string | undefined, offset: number): string {
  return callId === undefined ? `offset:${String(offset)}` : `call:${callId}`;
}

export function withCodexDetails(
  frictions: readonly ReaderFriction[],
  { records, from, home, earlier }: CodexDetailsInput,
): CodexDetails {
  const known = codexCalls(maskedInputText);
  for (const { id, input, inputOnly, ...call } of earlier) {
    if (inputOnly !== true) known.calls.set(id, call);
    if (input !== undefined) known.inputs.set(id, input);
  }
  const sources: DetailSources = { errors: new Map(), stops: new Map() };
  const customCalls = new Map<string, string>();
  const settled = new Set<string>();
  for (const { record, offset } of records) {
    const result = resultOf(record, known, home);
    track(record, result?.callId, { customCalls, settled });
    if (result?.failed !== true) continue;
    const { callId } = result;
    const key = keyOf(callKeyOf(callId, from + offset), 0);
    if (sources.errors.has(key)) continue;
    sources.errors.set(key, {
      input:
        (callId === undefined ? undefined : known.inputs.get(callId)) ??
        result.input,
      output: withoutOutputHeader(maskedText(result.error)),
    });
  }
  return {
    frictions: attach(frictions, sources, CODEX_SHELL_TOOLS, home),
    inputs: known.inputs,
    customCalls,
    settled,
  };
}
