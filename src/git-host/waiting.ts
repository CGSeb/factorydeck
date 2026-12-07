import { compareReferences, referenceOf } from '../issues/reference.ts';
import type { IssueBlocker, IssueStage } from './types.ts';

const NOT_OPEN_STAGES: ReadonlySet<IssueStage> = new Set<IssueStage>([
  'merged',
  'merged-by-person',
  'merged-after-person',
  'closed',
]);

export function waitingNumbers(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): number[] {
  if (stage === null || stage === undefined || NOT_OPEN_STAGES.has(stage)) {
    return [];
  }
  return blockedBy
    .filter(({ state }) => state === 'open' || state === 'unknown')
    .map(({ number }) => number)
    .toSorted((a, b) => compareReferences(referenceOf(a), referenceOf(b)));
}
