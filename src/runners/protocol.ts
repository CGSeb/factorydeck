import type { Database } from '../db/client.ts';
import type { RunnerOwner } from './runner-owner.ts';
import type { Claim } from './claim-check.ts';
import { type ClaimResult, claimJob } from './claim.ts';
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
import { type CheckedPause, type PauseResult, pauseRun } from './pause.ts';

export interface RunnerRuns {
  claim: (owner: RunnerOwner, claim: Claim) => Promise<ClaimResult>;
  events: (
    owner: RunnerOwner,
    runId: number | undefined,
    checked: CheckedEvents,
  ) => Promise<EventsResult>;
  pause: (
    owner: RunnerOwner,
    runId: number | undefined,
    checked: CheckedPause,
  ) => Promise<PauseResult>;
  complete: (
    owner: RunnerOwner,
    runId: number | undefined,
    completion: Completion | undefined,
  ) => Promise<CompleteResult>;
}

export function runnerRuns(
  db: Database,
  now: () => Date = () => new Date(),
): RunnerRuns {
  return {
    claim: (owner, claim) =>
      db.transaction((tx) => claimJob(tx, owner, claim, now())),
    events: (owner, runId, checked) =>
      db.transaction((tx) => storeEvents(tx, owner, runId, checked)),
    pause: (owner, runId, checked) =>
      db.transaction((tx) => pauseRun(tx, owner, runId, checked)),
    complete: (owner, runId, completion) =>
      db.transaction((tx) =>
        completeRun(tx, { owner, runId }, completion, now()),
      ),
  };
}
