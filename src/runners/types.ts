import type { Job, JobKind } from './job-types.ts';
import type { ProjectList } from './projects.ts';

export const ONLINE_SECONDS = 90;
export const RUNNER_NOT_FOUND = 'Runner not found';

export interface RunningJob {
  id: number;
  runId: number;
  kind: JobKind;
  project: string;
  projectName: string;
  issue: Job['issue'];
  issueKind: Job['issueKind'];
  pullRequest: Job['pullRequest'];
  startedAt: string;
  pausedUntil: string | null;
  cancelRequested: boolean;
}

export interface RunnerItem {
  id: number;
  name: string;
  account: { id: number; name: string };
  runnerToken: { id: number; name: string } | null;
  online: boolean;
  lastSeenAt: string;
  agents: string[];
  labels: string[];
  trackers: string[];
  slots: number;
  busy: number;
  runningJobs: RunningJob[];
  version: string;
  ownProjects: ProjectList | null;
  allowedProjects: ProjectList;
}

export type RunnersResponse =
  | { status: 'ok'; refreshSeconds: number; runners: RunnerItem[] }
  | { status: 'unreachable'; refreshSeconds: number };

export interface RunnerListItem extends RunnerItem {
  updateAvailable: boolean;
}

export type RunnerListResponse =
  | {
      status: 'ok';
      refreshSeconds: number;
      cliLatestVersion: string | null;
      runners: RunnerListItem[];
    }
  | { status: 'unreachable'; refreshSeconds: number };

export type RunnerRemoval =
  | { status: 'removed' }
  | { status: 'not-found' }
  | { status: 'online'; name: string }
  | { status: 'busy'; name: string };

export type RunnerProjectsChange =
  | { status: 'saved' }
  | { status: 'not-found' }
  | { status: 'unknown-project'; id: number };

export function onlineMessage(name: string): string {
  return `${name} is online`;
}

export function busyMessage(name: string): string {
  return `${name} still holds a job`;
}
