import type { Database } from '../db/client.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { closeMergedTickets } from './close-tickets.ts';
import type { LinearProject } from './collect-linear.ts';
import {
  type CollectedProject,
  cleanAfterCollection,
} from './flow-label-cleanup.ts';
import type { IssueCliFactory } from './issue-cli.ts';
import type { ProjectOutcomeSettings } from './outcome-settings.ts';

export interface AfterSaveRun {
  db: Database;
  secretKey: SecretKey;
  issueCli: IssueCliFactory;
  linear: LinearTransport;
}

export interface SavedProject extends CollectedProject {
  trackerChanges: number;
}

export interface AfterSave {
  flowLabelFailures: string[];
  ticketCloseFailures: string[];
}

export async function afterSave(
  run: AfterSaveRun,
  saved: SavedProject,
  linear: LinearProject | undefined,
  read: { token: string; settings: ProjectOutcomeSettings },
): Promise<AfterSave> {
  if (linear === undefined) {
    return {
      flowLabelFailures: await cleanAfterCollection(
        run.db,
        run.issueCli,
        saved,
        read,
      ),
      ticketCloseFailures: [],
    };
  }
  return {
    flowLabelFailures: [],
    ticketCloseFailures: await closeMergedTickets({
      db: run.db,
      secretKey: run.secretKey,
      transport: run.linear,
      linear,
      slug: saved.slug,
      remote: saved.remote,
      trackerChanges: saved.trackerChanges,
      done: read.settings.tracker.done,
    }),
  };
}
