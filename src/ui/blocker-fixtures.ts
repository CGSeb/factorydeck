import type { FeatureRow } from '../features/types.ts';
import type { IssueBlocker, IssueOutcome } from '../git-host/types.ts';
import { APP, found, withoutCall } from './feature-fixtures.ts';

export const openBlocker = (number: number): IssueBlocker => ({
  number,
  reference: String(number),
  title: `Blocker ${String(number)}`,
  state: 'open',
  stage: 'working',
});

export const mergedBlocker = (number: number): IssueBlocker => ({
  number,
  reference: String(number),
  title: `Blocker ${String(number)}`,
  state: 'merged',
  stage: 'merged',
});

export const closedBlocker = (number: number): IssueBlocker => ({
  number,
  reference: String(number),
  title: `Blocker ${String(number)}`,
  state: 'closed',
  stage: 'closed',
});

export const unknownBlocker = (number: number): IssueBlocker => ({
  number,
  reference: String(number),
  title: null,
  state: 'unknown',
  stage: null,
});

export interface BlockedRowOptions {
  stage: IssueOutcome['stage'];
  blockedBy: IssueBlocker[];
  lastAt?: string | null;
}

export function blockedRow(
  number: number,
  title: string,
  { stage, blockedBy, lastAt = null }: BlockedRowOptions,
): FeatureRow {
  return {
    ...withoutCall(
      found(APP, number, title),
      stage,
      lastAt === null ? undefined : { sessions: 1, lastAt },
    ),
    blockedBy,
  };
}

export const waitingOnOne = blockedRow(80, 'Show the cost per role', {
  stage: 'ready',
  blockedBy: [openBlocker(12)],
});

export const waitingOnThree = blockedRow(81, 'Export the board', {
  stage: 'ready',
  blockedBy: [
    mergedBlocker(9),
    openBlocker(12),
    unknownBlocker(30),
    openBlocker(15),
  ],
});

export const blockersMerged = blockedRow(82, 'Rename a project', {
  stage: 'ready',
  blockedBy: [mergedBlocker(9), closedBlocker(10)],
});

export const mergedWithOpenBlocker = blockedRow(83, 'Archive old sessions', {
  stage: 'merged',
  blockedBy: [openBlocker(12)],
  lastAt: '2026-01-06T10:00:00.000Z',
});
