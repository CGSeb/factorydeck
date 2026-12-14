import type {
  BatchApiCall,
  BatchClosingLine,
  BatchFriction,
  BatchPrompt,
} from '../cli-ingest/batch.ts';
import { field } from './codex-format.ts';
import type { FrictionBase } from './friction-rows.ts';
import type { KnownCall } from './frictions.ts';
import { type LogRecord, type TurnState, isObject } from './records.ts';
import type { Span } from './thread.ts';

export interface CodexState {
  lines: number;
  model: string;
  usageRecords: boolean;
  lastTotal: string | null;
}

export function codexState(value: unknown): CodexState {
  const stored = isObject(value) ? value : {};
  const lines = stored['lines'];
  const model = stored['model'];
  const lastTotal = stored['lastTotal'];
  return {
    lines: typeof lines === 'number' ? lines : 0,
    model: typeof model === 'string' ? model : '',
    usageRecords: stored['usageRecords'] === true,
    lastTotal: typeof lastTotal === 'string' ? lastTotal : null,
  };
}

export interface CodexSource {
  startOffset: number;
  historyStart: number | null;
}

export interface PendingOutput {
  base: FrictionBase;
  callId: string;
  output: unknown;
}

export interface CodexRows {
  calls: BatchApiCall[];
  prompts: BatchPrompt[];
  closingLines: BatchClosingLine[];
  frictions: BatchFriction[];
  toolCalls: Map<string, KnownCall>;
  outputs: PendingOutput[];
  dropTokenCountCalls: boolean;
  skipped: number;
  firstModel: string;
}

export function emptyRows(): CodexRows {
  return {
    calls: [],
    prompts: [],
    closingLines: [],
    frictions: [],
    toolCalls: new Map(),
    outputs: [],
    dropTokenCountCalls: false,
    skipped: 0,
    firstModel: '',
  };
}

export interface Reading {
  source: CodexSource;
  state: CodexState;
  rows: CodexRows;
  span: Span;
  main: TurnState | undefined;
  frictionKeys: Set<string>;
  callKeys: Set<string>;
}

export interface Entry {
  record: LogRecord;
  payload: unknown;
  at: Date;
  position: number;
  inherited: boolean;
}

export function textAt(value: unknown, ...path: string[]): string | undefined {
  const found = field(value, ...path);
  return typeof found === 'string' ? found : undefined;
}

export function eventType(entry: Entry): string | undefined {
  return entry.record.type === 'event_msg'
    ? textAt(entry.payload, 'type')
    : undefined;
}

export function offsetKey(entry: Entry): string {
  return `offset:${String(entry.position)}`;
}
