import type { Database } from '../db/client.ts';
import { lookupBlockers } from '../git-host/issue-blockers.ts';
import { lookupOutcomes } from '../git-host/query.ts';
import { waitingNumbers } from '../git-host/waiting.ts';
import type { Transaction } from '../ingest/store.ts';
import type { JobKind } from './job-types.ts';

export interface IssueKey {
  project: string;
  number: number;
}

export type HeldLookup = (key: IssueKey) => number[];

export const HOLDABLE_KINDS: readonly JobKind[] = ['build', 'fix'];

export function holdable(kind: string): boolean {
  return (HOLDABLE_KINDS as readonly string[]).includes(kind);
}

export async function lookupHeld(
  db: Database | Transaction,
  keys: readonly IssueKey[],
): Promise<HeldLookup> {
  if (keys.length === 0) return () => [];
  const [outcomeOf, blockersOf] = await Promise.all([
    lookupOutcomes(db, keys),
    lookupBlockers(db, keys),
  ]);
  return (key) => {
    const { issue, outcome } = outcomeOf(key);
    if (issue.status !== 'found' || outcome === null) return [];
    return waitingNumbers(outcome.stage, blockersOf(key));
  };
}
