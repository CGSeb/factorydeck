import { type FileReading, type LogTarget, settle } from './log-reading.ts';
import { cleanOutput } from './log-texts.ts';
import type { LogTexts } from './occurrence-types.ts';
import {
  type CodexCalls,
  type Result,
  resultOf,
  withoutOutputHeader,
} from './codex-results.ts';
import { parseCodexRecord } from '../ingest/codex-format.ts';

function matches(target: LogTarget, result: Result, offset: number): boolean {
  if (target.recordUuid === `offset:${String(offset)}`) return true;
  return (
    result.failed &&
    result.callId !== undefined &&
    target.recordUuid === `call:${result.callId}`
  );
}

function textsOf(
  result: Result,
  known: CodexCalls,
  home: string,
): LogTexts | null {
  const input =
    (result.callId === undefined
      ? undefined
      : known.inputs.get(result.callId)) ?? result.input;
  if (input === undefined) return null;
  return {
    kind: 'tool-error',
    input,
    output: cleanOutput(withoutOutputHeader(result.error), home),
  };
}

export function readCodexLine(
  reading: FileReading,
  known: CodexCalls,
  line: { offset: number; text: string },
): void {
  const record = parseCodexRecord(line.text.trim());
  if (record === undefined) return;
  const result = resultOf(record, known, reading.home);
  for (const target of reading.targets) {
    if (reading.found.has(target.key)) continue;
    if (result === undefined) {
      if (target.recordUuid === `offset:${String(line.offset)}`) {
        settle(reading, target, null);
      }
      continue;
    }
    if (!matches(target, result, line.offset)) continue;
    settle(
      reading,
      target,
      target.kind === 'tool-error'
        ? textsOf(result, known, reading.home)
        : null,
    );
  }
}
