import { toolErrorsOf } from '../ingest/frictions.ts';
import { recordUuidOf } from '../ingest/friction-rows.ts';
import { type LogRecord, parseRecord } from '../ingest/records.ts';
import { callInputs, hookMessage, withoutErrorTag } from './claude-texts.ts';
import { cleanMessage, cleanOutput } from './log-texts.ts';
import { type FileReading, type LogTarget, settle } from './log-reading.ts';
import type { LogTexts } from './occurrence-types.ts';

function textsOf(
  record: LogRecord,
  target: LogTarget,
  calls: ReadonlyMap<string, string>,
  home: string,
): LogTexts | null {
  if (target.kind === 'stop-blocked') {
    const errors = record['hookErrors'];
    if (
      record.type !== 'system' ||
      !Array.isArray(errors) ||
      target.position >= errors.length
    ) {
      return null;
    }
    return {
      kind: 'stop-blocked',
      message: cleanMessage(hookMessage(errors[target.position]), home),
    };
  }
  const error = toolErrorsOf(record).find(
    (candidate) => candidate.position === target.position,
  );
  const input = error === undefined ? undefined : calls.get(error.toolUseId);
  if (error === undefined || input === undefined) return null;
  return {
    kind: 'tool-error',
    input,
    output: cleanOutput(withoutErrorTag(error.text), home),
  };
}

export function readClaudeLine(
  reading: FileReading,
  calls: Map<string, string>,
  line: { offset: number; text: string },
): void {
  const record = parseRecord(line.text.trim());
  if (record === undefined) return;
  for (const [id, input] of callInputs(record, reading.home)) {
    calls.set(id, input);
  }
  const uuid = recordUuidOf(record, line.offset);
  for (const target of reading.targets) {
    if (target.recordUuid !== uuid || reading.found.has(target.key)) continue;
    settle(reading, target, textsOf(record, target, calls, reading.home));
  }
}
