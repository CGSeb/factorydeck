import type { IssueKind } from '../git-host/kind.ts';
import type {
  IssueBlocker,
  IssueStage,
  WorkItemIssue,
} from '../git-host/types.ts';
import type { IssueJob } from '../runners/job-types.ts';
import type { Tone } from './components/label-styles.ts';
import { waitingOn } from './components/waiting-on.ts';

export const BUILD = 'Build';

export interface BuildableIssue {
  issue: WorkItemIssue;
  kind: IssueKind | null;
  blockedBy: readonly IssueBlocker[];
  job: IssueJob | null;
}

export function isBuildable(
  { issue, kind, blockedBy, job }: BuildableIssue,
  stage: IssueStage | null | undefined,
): boolean {
  return (
    issue.status === 'found' &&
    stage === 'ready' &&
    kind !== 'bug' &&
    waitingOn(stage, blockedBy) === null &&
    job === null
  );
}

export function buildLabel(number: number): string {
  return `Build issue #${String(number)}`;
}

export function jobBadge(job: IssueJob): { label: string; tone: Tone } {
  if (job.cancelRequested) return { label: 'Cancelling…', tone: 'warning' };
  return job.state === 'running'
    ? { label: 'Building', tone: 'info' }
    : { label: 'Queued', tone: 'neutral' };
}

export function jobBadgeLabel(job: IssueJob, number: number): string {
  return `${jobBadge(job).label} job of issue #${String(number)}`;
}
