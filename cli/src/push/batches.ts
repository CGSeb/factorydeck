import { gzipSync } from 'node:zlib';
import { PARSER_VERSION } from '../../../src/cli-ingest/batch.ts';
import {
  MAX_BATCH_BYTES,
  MAX_DECOMPRESSED_BYTES,
  MAX_RECORDS,
  MAX_THREADS,
} from '../../../src/cli-ingest/batch-schema.ts';
import { type Cursor, type Step, nextStep } from './read-log.ts';

const BATCH_OVERHEAD = 64;

export interface BuiltBatch {
  steps: Step[];
  body: Buffer;
}

function fits(steps: readonly Step[], step: Step): boolean {
  if (steps.length === 0) return true;
  if (steps.length >= MAX_THREADS) return false;
  const bytes = steps.reduce((sum, item) => sum + item.bytes + 1, 0);
  const records = steps.reduce((sum, item) => sum + item.records, 0);
  return (
    BATCH_OVERHEAD + bytes + step.bytes <= MAX_DECOMPRESSED_BYTES &&
    records + step.records <= MAX_RECORDS
  );
}

export async function collectSteps(
  cursors: readonly Cursor[],
  onDone: (cursor: Cursor) => void,
): Promise<Step[]> {
  const steps: Step[] = [];
  for (const cursor of cursors) {
    if (cursor.done) continue;
    const step = await nextStep(cursor);
    if (step === undefined) {
      cursor.done = true;
      onDone(cursor);
      continue;
    }
    if (!fits(steps, step)) break;
    steps.push(step);
  }
  return steps;
}

function gzipped(steps: readonly Step[]): Buffer {
  const batch = {
    parserVersion: PARSER_VERSION,
    threads: steps.map((step) => step.thread),
  };
  return gzipSync(JSON.stringify(batch));
}

export function packBatch(all: readonly Step[]): BuiltBatch {
  let steps = [...all];
  for (;;) {
    const body = gzipped(steps);
    if (body.length <= MAX_BATCH_BYTES || steps.length === 1) {
      return { steps, body };
    }
    steps = steps.slice(0, Math.ceil(steps.length / 2));
  }
}
