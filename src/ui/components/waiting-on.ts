import type { IssueBlocker, IssueStage } from '../../git-host/types.ts';

export interface WaitingOn {
  number: number;
  more: number;
}

const NOT_OPEN_STAGES: ReadonlySet<IssueStage> = new Set<IssueStage>([
  'merged',
  'merged-by-person',
  'merged-after-person',
  'closed',
]);

export function waitingOn(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): WaitingOn | null {
  if (stage === null || stage === undefined || NOT_OPEN_STAGES.has(stage)) {
    return null;
  }
  const waiting = blockedBy
    .filter(({ state }) => state === 'open' || state === 'unknown')
    .map(({ number }) => number);
  if (waiting.length === 0) return null;
  return { number: Math.min(...waiting), more: waiting.length - 1 };
}

export function waitingShortText({ number, more }: WaitingOn): string {
  const text = `Waiting on #${String(number)}`;
  return more > 0 ? `${text} +${String(more)}` : text;
}

export function waitingSpokenText({ number, more }: WaitingOn): string {
  const text = `Waiting on issue ${String(number)}`;
  return more > 0 ? `${text} and ${String(more)} more` : text;
}
