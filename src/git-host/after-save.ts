import type { Database } from '../db/client.ts';
import type { SecretKey } from '../team/token-cipher.ts';
import type { Clock } from '../trackers/deadline.ts';
import type { JiraTransport } from '../trackers/jira.ts';
import type { LinearTransport } from '../trackers/linear.ts';
import { closeMergedJiraTickets } from './close-jira-tickets.ts';
import { closeMergedTickets } from './close-tickets.ts';
import { isJiraProject } from './collect-jira.ts';
import type { TrackerProject } from './collect-linear.ts';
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
  jira: JiraTransport;
  jiraClock?: Clock;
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
  linear: TrackerProject | undefined,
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
  if (isJiraProject(linear)) {
    return {
      flowLabelFailures: [],
      ticketCloseFailures: await closeMergedJiraTickets({
        db: run.db,
        secretKey: run.secretKey,
        transport: run.jira,
        jira: linear,
        slug: saved.slug,
        remote: saved.remote,
        trackerChanges: saved.trackerChanges,
        done: read.settings.tracker.done,
        ...(run.jiraClock === undefined ? {} : { clock: run.jiraClock }),
      }),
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
