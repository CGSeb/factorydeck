import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, vi } from 'vitest';
import type { BatchInput } from '../cli-ingest/batch-schema.ts';
import type { Database } from '../db/client.ts';
import { friction, frictionDetail } from '../db/schema.ts';
import { minutes } from './cli-batch.ts';
import { type FrictionInput, batch, failedCommand } from './cli-frictions.ts';

type ToolErrorInput = Extract<FrictionInput, { kind: 'tool-error' }>;
type StopBlockInput = Extract<FrictionInput, { kind: 'stop-blocked' }>;

export interface StoredDetail {
  recordUuid: string;
  kind: string;
  shell: boolean | null;
  input: string | null;
  output: string;
  outputHead: string | null;
}

export const SECRET = 'sk-live-detail-text';

export function shellError(
  recordId = 'rec-1',
  output = 'exit 2',
): ToolErrorInput {
  return {
    ...failedCommand(recordId),
    details: {
      shell: true,
      input: 'pnpm test',
      output,
      outputHead: null,
    },
  };
}

export function readError(): ToolErrorInput {
  return {
    kind: 'tool-error',
    recordId: 'rec-3',
    position: 0,
    at: minutes(4),
    tool: 'Read',
    category: 'tool-misuse',
    details: {
      shell: false,
      input: '{"file_path":"/tmp/a.ts"}',
      output: 'File does not exist.',
      outputHead: 'File does not exist.',
    },
  };
}

export function stopBlock(message = 'Run pnpm check first.'): StopBlockInput {
  return {
    kind: 'stop-blocked',
    recordId: 'rec-2',
    position: 0,
    at: minutes(5),
    hookCommand: '~/.claude/hooks/check.sh',
    details: { message, messageHead: message },
  };
}

export async function storedDetails(db: Database): Promise<StoredDetail[]> {
  return db
    .select({
      recordUuid: friction.recordUuid,
      kind: friction.kind,
      shell: frictionDetail.shell,
      input: frictionDetail.input,
      output: frictionDetail.output,
      outputHead: frictionDetail.outputHead,
    })
    .from(frictionDetail)
    .innerJoin(friction, eq(friction.id, frictionDetail.frictionId))
    .orderBy(friction.recordUuid);
}

export function continued(frictions: FrictionInput[]): BatchInput {
  const next = batch(frictions);
  return {
    ...next,
    threads: next.threads.map((thread) => ({
      ...thread,
      from: thread.readTo,
      readTo: thread.readTo * 2,
    })),
  };
}

export function capturePrinted(): () => string[] {
  let printed: string[] = [];
  beforeEach(() => {
    printed = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        printed.push(args.map(String).join(' '));
      });
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  return () => printed;
}
