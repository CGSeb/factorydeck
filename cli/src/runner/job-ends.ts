import { constants } from 'node:os';
import type { Exit } from './process-group.ts';
import type { Completion } from './run-api.ts';
import { MAX_FAILURE, MAX_RESULT, sendable } from './texts.ts';

export type StopReason = 'cancelled' | 'idle' | 'stopped' | 'drop';

export const STOPPED_FAILURE = 'The runner was stopped';

export function failed(
  failure: string,
  result: string | null = null,
): Completion {
  return { outcome: 'failed', exitCode: null, result, failure };
}

export function stoppedCompletion(
  reason: Exclude<StopReason, 'drop'>,
  result: string | null,
): Completion {
  if (reason === 'stopped') return failed(STOPPED_FAILURE, result);
  return { outcome: reason, exitCode: null, result, failure: null };
}

function exitCodeOf(exit: Exit): number | null {
  if (exit.code !== null) return exit.code;
  if (exit.signal === null) return null;
  return 128 + constants.signals[exit.signal];
}

export function exitCompletion(exit: Exit, result: string | null): Completion {
  const code = exitCodeOf(exit);
  if (code === 0) {
    return { outcome: 'succeeded', exitCode: 0, result, failure: null };
  }
  return {
    outcome: 'failed',
    exitCode: code,
    result,
    failure: `Claude Code exited with code ${String(code)}`,
  };
}

export function sendableCompletion(completion: Completion): Completion {
  return {
    ...completion,
    result:
      completion.result === null
        ? null
        : sendable(completion.result, MAX_RESULT),
    failure:
      completion.failure === null
        ? null
        : sendable(completion.failure, MAX_FAILURE),
  };
}

export function endLine(completion: Completion): string {
  if (completion.outcome === 'failed')
    return `failed: ${completion.failure ?? ''}`;
  return completion.outcome;
}
