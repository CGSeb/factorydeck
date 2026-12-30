import { compareText } from '../text/compare.ts';
import {
  type TrackerKind,
  trackerKindOf,
} from '../trackers/connection-types.ts';
import type { WaitingFor } from './job-types.ts';
import { type Projects, allows } from './projects.ts';

export interface OnlineRunner {
  id: number;
  agents: readonly string[];
  labels: readonly string[];
  trackers: readonly string[];
  projects: Projects;
}

export interface WaitingJob {
  agent: string;
  roleAgents: readonly string[];
  runsOn: readonly string[];
  projectId: number;
  tracker: TrackerKind | null;
}

const NOTHING = { agent: null, labels: [], project: false, tracker: null };

function missingLabels(
  runsOn: readonly string[],
  runner: OnlineRunner,
): string[] {
  return runsOn.filter((label) => !runner.labels.includes(label));
}

function labelsWaiting(
  runsOn: readonly string[],
  candidates: readonly OnlineRunner[],
): WaitingFor | null {
  let closest: string[] | undefined;
  for (const runner of candidates) {
    const missing = missingLabels(runsOn, runner);
    if (missing.length === 0) return null;
    if (closest === undefined || missing.length < closest.length) {
      closest = missing;
    }
  }
  return { ...NOTHING, labels: [...new Set(closest)].toSorted(compareText) };
}

export function waitingFor(
  job: WaitingJob,
  runners: readonly OnlineRunner[],
): WaitingFor | null {
  let reporting = runners;
  const required = job.roleAgents.length === 0 ? [job.agent] : job.roleAgents;
  for (const agent of required) {
    reporting = reporting.filter((runner) => runner.agents.includes(agent));
    if (reporting.length === 0) return { ...NOTHING, agent };
  }
  const allowed = reporting.filter((runner) =>
    allows(runner.projects, job.projectId),
  );
  if (allowed.length === 0) return { ...NOTHING, project: true };
  const { tracker } = job;
  const candidates = allowed
    .filter((runner) => tracker === null || runner.trackers.includes(tracker))
    .toSorted((a, b) => a.id - b.id);
  if (candidates.length === 0) return { ...NOTHING, tracker };
  return labelsWaiting(job.runsOn, candidates);
}

export function queuedWaiting(
  row: Omit<WaitingJob, 'tracker'> & {
    state: string;
    trackerKind: string | null;
  },
  runners: readonly OnlineRunner[],
): WaitingFor | null {
  if (row.state !== 'queued') return null;
  const { trackerKind } = row;
  const tracker = trackerKind === null ? null : trackerKindOf(trackerKind);
  return waitingFor({ ...row, tracker }, runners);
}
