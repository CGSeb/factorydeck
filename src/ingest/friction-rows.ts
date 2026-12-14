import type { BatchFriction } from '../cli-ingest/batch.ts';
import {
  type FrictionFields,
  NO_FRICTION_FIELDS,
  type KnownCall,
  type ToolCall,
  compactionOf,
  isCompactionTrigger,
  stopBlockedOf,
  toolCallsOf,
  toolErrorFields,
  toolErrorsOf,
} from './frictions.ts';
import { type LogRecord, stringOf, timestampOf } from './records.ts';

/** What every friction of a record carries, in the shape of the batch. */
export interface FrictionBase {
  recordId: string;
  position: number;
  at: string;
}

interface PendingToolError {
  base: FrictionBase;
  toolUseId: string;
  text: string;
}

export interface FrictionCollector {
  frictions: BatchFriction[];
  toolErrors: PendingToolError[];
  toolCalls: Map<string, ToolCall>;
  untimed: number;
}

export function frictionCollector(): FrictionCollector {
  return { frictions: [], toolErrors: [], toolCalls: new Map(), untimed: 0 };
}

export function frictionOf(
  base: FrictionBase,
  fields: FrictionFields,
): BatchFriction {
  return { ...base, ...NO_FRICTION_FIELDS, ...fields };
}

export interface FrictionRecord {
  record: LogRecord;
  recordId: string;
  at: Date | undefined;
}

export function collectFrictions(
  collector: FrictionCollector,
  home: string,
  { record, recordId, at }: FrictionRecord,
): void {
  for (const [id, call] of toolCallsOf(record)) {
    collector.toolCalls.set(id, call);
  }
  const errors = toolErrorsOf(record);
  const stops = stopBlockedOf(record, home);
  const compaction = compactionOf(record);
  const found =
    errors.length + stops.length + (compaction === undefined ? 0 : 1);
  if (found === 0) return;
  if (at === undefined) {
    if (record.type === 'system') collector.untimed += 1;
    return;
  }
  const iso = at.toISOString();
  const base = (position: number): FrictionBase => ({
    recordId,
    position,
    at: iso,
  });
  for (const error of errors) {
    collector.toolErrors.push({
      base: base(error.position),
      toolUseId: error.toolUseId,
      text: error.text,
    });
  }
  stops.forEach((fields, position) => {
    collector.frictions.push(frictionOf(base(position), fields));
  });
  const trigger = compaction?.trigger ?? null;
  if (compaction !== undefined && isCompactionTrigger(trigger)) {
    collector.frictions.push(frictionOf(base(0), { ...compaction, trigger }));
  }
}

export function frictionRows(
  collector: FrictionCollector,
  earlierCalls: ReadonlyMap<string, KnownCall> = new Map(),
): BatchFriction[] {
  return [
    ...collector.frictions,
    ...collector.toolErrors.map(({ base, toolUseId, text }) =>
      frictionOf(
        base,
        toolErrorFields(
          text,
          collector.toolCalls.get(toolUseId) ?? earlierCalls.get(toolUseId),
        ),
      ),
    ),
  ];
}

export function readFrictions(
  records: readonly { record: LogRecord; offset: number }[],
  home: string,
  startOffset: number,
): FrictionCollector {
  const collector = frictionCollector();
  for (const { record, offset } of records) {
    collectFrictions(collector, home, {
      record,
      recordId: recordIdOf(record, startOffset + offset),
      at: timestampOf(record),
    });
  }
  return collector;
}

export function recordIdOf(record: LogRecord, position: number): string {
  return stringOf(record, 'uuid') ?? `offset:${String(position)}`;
}
