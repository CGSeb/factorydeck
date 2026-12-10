import type { Database } from '../db/client.ts';
import { lookupBlockerChains } from '../git-host/issue-blockers.ts';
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

export async function lookupFeatureBlockers(
  db: Database,
  keys: readonly Key[],
): Promise<FeatureBlockerLookup> {
  const chains = await lookupBlockerChains(db, keys);
  if (chains === null) return () => [];
  const { blockersOf, blockerKeys, outcomeOf, ownBlockersOf } = chains;
  const jobOf = await lookupIssueJobs(db, blockerKeys);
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
