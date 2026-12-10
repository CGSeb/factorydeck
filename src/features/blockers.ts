import type { Database } from '../db/client.ts';
import { lookupBlockers } from '../git-host/issue-blockers.ts';
import { lookupOutcomes } from '../git-host/query.ts';
import type { IssueBlocker, WorkItemIssue } from '../git-host/types.ts';
import { waitingReferences } from '../git-host/waiting.ts';
import { lookupIssueJobs } from '../runners/issue-jobs.ts';
import type { FeatureBlocker } from './types.ts';

interface Key {
  project: string;
  reference: string;
}

export type FeatureBlockerLookup = (key: Key) => FeatureBlocker[];

function unknownDetails(blocker: IssueBlocker): FeatureBlocker {
  return { ...blocker, kind: null, job: null, waitingOn: [] };
}

function blockerKeys(
  keys: readonly Key[],
  blockersOf: (key: Key) => IssueBlocker[],
): Key[] {
  const found = new Map<string, Key>();
  for (const key of keys) {
    for (const { reference, state } of blockersOf(key)) {
      if (state === 'unknown') continue;
      found.set(`${reference} ${key.project}`, {
        project: key.project,
        reference,
      });
    }
  }
  return [...found.values()];
}

export async function lookupFeatureBlockers(
  db: Database,
  keys: readonly Key[],
): Promise<FeatureBlockerLookup> {
  const blockersOf = await lookupBlockers(db, keys);
  const blockers = blockerKeys(keys, blockersOf);
  if (blockers.length === 0) {
    return (key) => blockersOf(key).map(unknownDetails);
  }
  const [outcomeOf, jobOf, ownBlockersOf] = await Promise.all([
    lookupOutcomes(db, blockers),
    lookupIssueJobs(db, blockers),
    lookupBlockers(db, blockers),
  ]);
  return (key) =>
    blockersOf(key).map((blocker): FeatureBlocker => {
      if (blocker.state === 'unknown') return unknownDetails(blocker);
      const own = { project: key.project, reference: blocker.reference };
      return {
        ...blocker,
        kind: outcomeOf(own).kind,
        job: jobOf(own),
        waitingOn: waitingReferences(blocker.stage, ownBlockersOf(own)),
      };
    });
}

export function foundFeatureBlockers(
  lookup: FeatureBlockerLookup,
  key: Key,
  issue: WorkItemIssue,
): FeatureBlocker[] {
  return issue.status === 'found' ? lookup(key) : [];
}
