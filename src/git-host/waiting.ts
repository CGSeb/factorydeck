import { compareReferences } from '../issues/reference.ts';
import type { IssueBlocker, IssueStage } from './types.ts';

const NOT_OPEN_STAGES: ReadonlySet<IssueStage> = new Set<IssueStage>([
  'merged',
  'merged-by-person',
  'merged-after-person',
  'closed',
]);

export function waitingBlockers<T extends IssueBlocker>(
  stage: IssueStage | null | undefined,
  blockedBy: readonly T[],
): T[] {
  if (stage === null || stage === undefined || NOT_OPEN_STAGES.has(stage)) {
    return [];
  }
  return blockedBy
    .filter(({ state }) => state === 'open' || state === 'unknown')
    .toSorted((left, right) =>
      compareReferences(left.reference, right.reference),
    );
}

export function waitingReferences(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): string[] {
  return waitingBlockers(stage, blockedBy).map(({ reference }) => reference);
}
