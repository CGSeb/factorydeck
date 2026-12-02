import type { Database } from '../db/client.ts';
import { type Claim, type ClaimResult, claimJob } from './claim.ts';
import {
  type CompleteResult,
  type Completion,
  completeRun,
} from './complete.ts';
import {
  type CheckedEvents,
  type EventsResult,
  storeEvents,
} from './events.ts';

export interface RunnerRuns {
  claim: (connectionId: number, claim: Claim) => Promise<ClaimResult>;
  events: (
    connectionId: number,
    runId: number | undefined,
    checked: CheckedEvents,
  ) => Promise<EventsResult>;
  complete: (
    connectionId: number,
    runId: number | undefined,
    completion: Completion | undefined,
  ) => Promise<CompleteResult>;
}

export function runnerRuns(
  db: Database,
  now: () => Date = () => new Date(),
): RunnerRuns {
  return {
    claim: (connectionId, claim) =>
      db.transaction((tx) => claimJob(tx, connectionId, claim, now())),
    events: (connectionId, runId, checked) =>
      db.transaction((tx) => storeEvents(tx, connectionId, runId, checked)),
    complete: (connectionId, runId, completion) =>
      db.transaction((tx) =>
        completeRun(tx, { connectionId, runId }, completion, now()),
      ),
  };
}
