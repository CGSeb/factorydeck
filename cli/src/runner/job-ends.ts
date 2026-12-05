import type { Exit } from './process-group.ts';
import type { Completion } from './run-api.ts';
import { MAX_FAILURE, MAX_RESULT, cut, masked, sendable } from './texts.ts';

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

const ERROR_LINE_LENGTH = 200;

export interface ExitFacts {
  name: string;
  failedItself: boolean;
  errorLine: string;
}

export function exitCompletion(
  exit: Exit,
  result: string | null,
  facts: ExitFacts,
): Completion {
  if (exit.code === 0) {
    return { outcome: 'succeeded', exitCode: 0, result, failure: null };
  }
  if (exit.signal !== null) {
    return failed(`${facts.name} was stopped by ${exit.signal}`, result);
  }
  const line =
    facts.failedItself || facts.errorLine === ''
      ? ''
      : `: ${cut(masked(facts.errorLine), ERROR_LINE_LENGTH)}`;
  return {
    outcome: 'failed',
    exitCode: exit.code,
    result,
    failure: `${facts.name} exited with code ${String(exit.code)}${line}`,
  };
}

const MAX_SESSION_ID = 200;

function sendableSession(id: string | null | undefined): {
  sessionId?: string;
} {
  if (id === undefined || id === null || id.includes('\0')) return {};
  const length = Array.from(id).length;
  return length >= 1 && length <= MAX_SESSION_ID ? { sessionId: id } : {};
}

export function sendableCompletion(
  completion: Completion,
  stream: { sessionId: string | null } | undefined,
): Completion {
  return {
    ...completion,
    ...sendableSession(stream?.sessionId),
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
