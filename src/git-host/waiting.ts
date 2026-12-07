import { compareReferences } from '../issues/reference.ts';
import type { IssueBlocker, IssueStage } from './types.ts';

const NOT_OPEN_STAGES: ReadonlySet<IssueStage> = new Set<IssueStage>([
  'merged',
  'merged-by-person',
  'merged-after-person',
  'closed',
]);

export function waitingReferences(
  stage: IssueStage | null | undefined,
  blockedBy: readonly IssueBlocker[],
): string[] {
  if (stage === null || stage === undefined || NOT_OPEN_STAGES.has(stage)) {
    return [];
  }
  return blockedBy
    .filter(({ state }) => state === 'open' || state === 'unknown')
    .map(({ reference }) => reference)
    .toSorted(compareReferences);
}
