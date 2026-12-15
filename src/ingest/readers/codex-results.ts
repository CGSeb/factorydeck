import type { InputText } from '../../frictions/log-texts.ts';
import { field } from '../codex-format.ts';
import {
  commandText,
  functionCallOf,
  outputFriction,
  parseJson,
} from '../codex-frictions.ts';
import { textAt } from '../codex-reading.ts';
import type { KnownCall } from '../frictions.ts';
import { type LogRecord, isObject } from '../records.ts';

export interface CodexCalls {
  calls: Map<string, KnownCall>;
  inputs: Map<string, string>;
  inputText: InputText;
}

export function codexCalls(texts: InputText): CodexCalls {
  return { calls: new Map(), inputs: new Map(), inputText: texts };
}

interface Texts {
  home: string;
  inputText: InputText;
}

export interface Result {
  callId: string | undefined;
  failed: boolean;
  input: string | undefined;
  error: string;
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(isObject)
    .flatMap((block) =>
      typeof block['text'] === 'string' ? [block['text']] : [],
    )
    .join('\n');
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value !== '') return value;
  }
  return '';
}

function argumentsText(value: unknown, texts: Texts): string | undefined {
  if (value === undefined) return undefined;
  const parsed =
    typeof value === 'string' ? (parseJson(value) ?? value) : value;
  return texts.inputText(parsed, undefined, texts.home);
}

function shellInput(command: unknown, texts: Texts): string | undefined {
  const text = commandText(command);
  return text === undefined
    ? undefined
    : texts.inputText(undefined, text, texts.home);
}

function errorText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isObject(value)) {
    return firstText(value['message'], contentText(value['content']));
  }
  return '';
}

function commandResult(
  callId: string | undefined,
  source: unknown,
  texts: Texts,
): Result {
  const exitCode = field(source, 'exit_code');
  return {
    callId,
    failed: typeof exitCode === 'number' && exitCode !== 0,
    input: shellInput(field(source, 'command'), texts),
    error: firstText(
      field(source, 'aggregated_output'),
      field(source, 'aggregatedOutput'),
      field(source, 'formatted_output'),
      [field(source, 'stderr'), field(source, 'stdout')]
        .filter((part) => typeof part === 'string' && part !== '')
        .join('\n'),
    ),
  };
}

function itemResult(payload: unknown, texts: Texts): Result | undefined {
  const item = field(payload, 'item');
  const type = textAt(item, 'type');
  if (type === 'CommandExecution') {
    return commandResult(textAt(item, 'id'), item, texts);
  }
  if (type !== 'McpToolCall') return undefined;
  return {
    callId: textAt(item, 'id'),
    failed:
      field(item, 'result', 'isError') === true ||
      textAt(item, 'status') === 'failed',
    input: argumentsText(field(item, 'arguments'), texts),
    error: firstText(
      contentText(field(item, 'result', 'content')),
      errorText(field(item, 'error')),
    ),
  };
}

function mcpEndResult(payload: unknown, texts: Texts): Result {
  const result = field(payload, 'result');
  const err = field(result, 'Err');
  return {
    callId: textAt(payload, 'call_id'),
    failed: err !== undefined || field(result, 'Ok', 'isError') === true,
    input: argumentsText(field(payload, 'invocation', 'arguments'), texts),
    error: firstText(
      errorText(err),
      contentText(field(result, 'Ok', 'content')),
    ),
  };
}

function patchResult(payload: unknown): Result {
  return {
    callId: textAt(payload, 'call_id'),
    failed: field(payload, 'success') === false,
    input: undefined,
    error: firstText(field(payload, 'stderr'), field(payload, 'stdout')),
  };
}

const EVENT_RESULTS: ReadonlyMap<
  string,
  (payload: unknown, texts: Texts) => Result | undefined
> = new Map([
  [
    'exec_command_end',
    (payload: unknown, texts: Texts) =>
      commandResult(textAt(payload, 'call_id'), payload, texts),
  ],
  ['item_completed', itemResult],
  ['mcp_tool_call_end', mcpEndResult],
  ['patch_apply_end', patchResult],
]);

function eventResult(payload: unknown, texts: Texts): Result | undefined {
  const type = textAt(payload, 'type');
  return type === undefined
    ? undefined
    : EVENT_RESULTS.get(type)?.(payload, texts);
}

function outputText(output: unknown): string {
  const parsed = typeof output === 'string' ? parseJson(output) : output;
  const inner = field(parsed, 'output');
  if (typeof inner === 'string') return inner;
  if (typeof output === 'string') return output;
  return contentText(output);
}

function outputResult(
  payload: unknown,
  { calls }: CodexCalls,
): Result | undefined {
  const callId = textAt(payload, 'call_id');
  if (callId === undefined) return undefined;
  const output = field(payload, 'output');
  return {
    callId,
    failed: outputFriction(output, calls.get(callId)) !== undefined,
    input: undefined,
    error: outputText(output),
  };
}

function rememberCall(payload: unknown, known: CodexCalls, home: string): void {
  const type = textAt(payload, 'type');
  if (type === 'custom_tool_call') {
    const callId = textAt(payload, 'call_id');
    const input = field(payload, 'input');
    if (callId !== undefined && input !== undefined) {
      known.inputs.set(callId, known.inputText(input, undefined, home));
    }
    return;
  }
  if (type !== 'function_call') return;
  const call = functionCallOf(payload);
  if (call === undefined) return;
  const [callId, toolCall] = call;
  known.calls.set(callId, toolCall);
  known.inputs.set(
    callId,
    toolCall.command === undefined
      ? (argumentsText(field(payload, 'arguments'), {
          home,
          inputText: known.inputText,
        }) ?? '')
      : known.inputText(undefined, toolCall.command, home),
  );
}

export function resultOf(
  record: LogRecord,
  known: CodexCalls,
  home: string,
): Result | undefined {
  const payload = record['payload'];
  if (record.type === 'event_msg') {
    return eventResult(payload, { home, inputText: known.inputText });
  }
  if (record.type !== 'response_item') return undefined;
  if (textAt(payload, 'type') === 'function_call_output') {
    return outputResult(payload, known);
  }
  rememberCall(payload, known, home);
  return undefined;
}

const OUTPUT_HEADER =
  /^(?:Exit code:? -?\d+|Process exited with code -?\d+|Original token count: \d+|Output:)$/;
const FREE_HEADERS = ['Wall time: ', 'Chunk ID: '];
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

function isOutputHeader(line: string): boolean {
  const header = line.trimStart();
  const free = FREE_HEADERS.find((prefix) => header.startsWith(prefix));
  if (free === undefined) return OUTPUT_HEADER.test(header.trimEnd());
  return !LINE_TERMINATOR.test(header.slice(free.length).trimEnd());
}

export function withoutOutputHeader(text: string): string {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => !isOutputHeader(line));
  return start === -1 ? '' : lines.slice(start).join('\n');
}
