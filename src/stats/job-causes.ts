export const RUN_CAUSES = [
  'Repository',
  'Test stack',
  'Agent',
  'Runner version',
  'No output',
  'Runner stopped',
  'Runner lost',
  'Not recorded',
  'Other',
] as const;

export type RunCause = (typeof RUN_CAUSES)[number];

const RUNNER_STOPPED = 'The runner was stopped';
const AGENT_START = /^Could not start .+: /;
const AGENT_END = /^[^:]+ (exited with code -?\d+|was stopped by \S+)/;

function startsWithAny(text: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => text.startsWith(prefix));
}

function failureCause(failure: string | null): RunCause {
  if (failure === null || failure.trim() === '') return 'Not recorded';
  if (failure.startsWith('Could not update')) return 'Repository';
  if (
    startsWithAny(failure, [
      'Could not start the test stack',
      'This runner has no Docker',
    ])
  ) {
    return 'Test stack';
  }
  if (failure === RUNNER_STOPPED) return 'Runner stopped';
  if (startsWithAny(failure, ['This runner cannot run', 'No adapter for'])) {
    return 'Runner version';
  }
  if (AGENT_START.test(failure) || AGENT_END.test(failure)) return 'Agent';
  return 'Other';
}

export function causeOf(outcome: string, failure: string | null): RunCause {
  if (outcome === 'idle') return 'No output';
  if (outcome === 'lost') return 'Runner lost';
  return failureCause(failure);
}
