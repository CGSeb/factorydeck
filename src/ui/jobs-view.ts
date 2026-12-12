import { displayReference } from '../issues/reference.ts';
import { JOB_LIST_LIMIT } from '../runners/job-types.ts';
import type { GroupMarker } from './components/DataTable.tsx';
import type { GroupStripItem } from './components/GroupStrip.tsx';
import {
  type ShownColumn,
  shownColumns,
} from './components/grouped-columns.ts';
import {
  waitingOfReferences,
  waitingShortText,
  waitingSpokenText,
} from './components/waiting-on.ts';
import type { Tone } from './components/label-styles.ts';
import {
  MISSING,
  formatAgo,
  formatCount,
  formatDateTime,
  formatElapsed,
} from './format.ts';
import type { GroupFoldsConfig } from './group-folds.ts';
import { waitingSubject } from './job-shape.ts';
import type { Job, JobCounts, JobFilter, JobsView } from './jobs-api.ts';

export const JOBS_TITLE = 'Jobs';
export const JOBS_PATH = '/jobs';
export const NO_JOB = 'No job yet.';
export const NO_JOB_HINT =
  'Open an issue and choose Build, or press Build on a Ready row of the overview.';
export const NO_JOB_IN_STATE = 'No job in this state.';
export const LIMIT_LINE = `Showing the ${formatCount(JOB_LIST_LIMIT)} most recently ended jobs.`;
export const STATE_HINT = 'Click a state to see only its jobs.';
export const ACTIVE_REFRESH_SECONDS = 5;
export const AUTOMATIC = 'Automatic';

export function starterName(job: Pick<Job, 'auto' | 'createdBy'>): string {
  if (job.auto) return AUTOMATIC;
  return job.createdBy?.name ?? MISSING;
}

export const JOB_GROUPS = ['running', 'queued', 'ended'] as const;

const STRIP_GROUPS: readonly JobFilter[] = ['queued', 'running', 'ended'];

export const JOB_GROUP_LABELS: Record<JobFilter, string> = {
  queued: 'Queued',
  running: 'Running',
  ended: 'Ended',
};

export const JOB_GROUP_MARKERS: Record<JobFilter, GroupMarker> = {
  queued: { stage: 'in-review' },
  running: { stage: 'working' },
  ended: { color: 'var(--fd-muted)' },
};

export const JOB_GROUP_FOLDS: GroupFoldsConfig<JobFilter> = {
  page: 'jobs',
  groups: JOB_GROUPS,
  folded: ['ended'],
};

export function jobGroupOf({ state }: Pick<Job, 'state'>): JobFilter {
  return state === 'queued' || state === 'running' ? state : 'ended';
}

export interface JobGroup {
  group: JobFilter;
  jobs: Job[];
}

export function jobGroups(
  jobs: readonly Job[],
  selected: JobFilter | null,
): JobGroup[] {
  return JOB_GROUPS.filter((group) => selected === null || group === selected)
    .map((group) => ({
      group,
      jobs: jobs.filter((item) => jobGroupOf(item) === group),
    }))
    .filter((entry) => entry.jobs.length > 0);
}

export function stripItems(
  counts: JobCounts | undefined,
): GroupStripItem<JobFilter>[] {
  return STRIP_GROUPS.map((group) => ({
    group,
    label: JOB_GROUP_LABELS[group],
    marker: JOB_GROUP_MARKERS[group],
    ...(counts === undefined ? {} : { count: counts[group] }),
    ...(group === 'ended' ? { note: endedBreakdown(counts ?? NO_ENDED) } : {}),
  }));
}

const NO_ENDED = { succeeded: 0, failed: 0, cancelled: 0 };

export function endedBreakdown(
  counts: Pick<JobCounts, 'succeeded' | 'failed' | 'cancelled'>,
): string {
  return `${formatCount(counts.succeeded)} finished · ${formatCount(counts.failed)} failed · ${formatCount(counts.cancelled)} cancelled`;
}

export function jobsSummary(counts: JobCounts): string {
  return `${formatCount(counts.queued)} queued · ${formatCount(counts.running)} running`;
}

export function queueLine(
  queue: { queued: number; oldestQueuedAt: string | null },
  now: Date,
): string | undefined {
  if (queue.queued <= 0 || queue.oldestQueuedAt === null) return undefined;
  const waiting = formatElapsed(
    now.getTime() - new Date(queue.oldestQueuedAt).getTime(),
  );
  return `${formatCount(queue.queued)} queued · oldest waiting ${waiting}`;
}

export function jobsRefreshSeconds(view: JobsView): number {
  if (view.status !== 'ok') return view.refreshSeconds;
  const { queued, running } = view.counts;
  return queued > 0 || running > 0
    ? ACTIVE_REFRESH_SECONDS
    : view.refreshSeconds;
}

export interface Badge {
  label: string;
  tone: Tone;
}

export const PAUSED = 'Paused';

export type PauseFields = Pick<
  Job,
  'state' | 'cancelRequested' | 'pausedUntil'
>;

export function pausedUntilOf(job: PauseFields): string | undefined {
  if (job.state !== 'running' || job.cancelRequested) return undefined;
  return job.pausedUntil ?? undefined;
}

export function resumeText(job: PauseFields): string | undefined {
  const until = pausedUntilOf(job);
  return until === undefined ? undefined : `Resumes ${formatDateTime(until)}`;
}

export function stateBadge(job: PauseFields): Badge {
  switch (job.state) {
    case 'queued':
      return { label: 'Queued', tone: 'warning' };
    case 'running':
      if (job.cancelRequested) return { label: 'Cancelling…', tone: 'danger' };
      return pausedUntilOf(job) === undefined
        ? { label: 'Running', tone: 'info' }
        : { label: PAUSED, tone: 'warning' };
    case 'succeeded':
      return { label: 'Finished', tone: 'success' };
    case 'failed':
      return { label: 'Failed', tone: 'danger' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'danger' };
  }
}

export function runsNow(job: PauseFields): boolean {
  return (
    job.state === 'running' &&
    !job.cancelRequested &&
    pausedUntilOf(job) === undefined
  );
}

export interface HeldText {
  shown: string;
  spoken: string;
}

export function heldText(
  job: Pick<Job, 'state' | 'waitingOnReferences'>,
): HeldText | undefined {
  if (job.state !== 'queued') return undefined;
  const waiting = waitingOfReferences(job.waitingOnReferences);
  if (waiting === null) return undefined;
  return {
    shown: waitingShortText(waiting),
    spoken: waitingSpokenText(waiting),
  };
}

export function waitingText(job: Job): string | undefined {
  if (job.state !== 'queued' || job.waitingFor === null) return undefined;
  if (heldText(job) !== undefined) return undefined;
  return waitingSubject(job.waitingFor, job.projectName);
}

export function jobAction({
  kind,
  issueKind,
  pullRequest,
}: Pick<Job, 'kind' | 'issueKind' | 'pullRequest'>): string {
  switch (kind) {
    case 'build':
      return 'Build';
    case 'fix':
      return 'Fix';
    case 'answer':
      return issueKind === 'bug' ? 'Answer and fix' : 'Answer and build';
    case 'changes':
      return pullRequest === null
        ? 'Changes for'
        : `Changes on #${String(pullRequest)} for`;
  }
}

export function jobIssueText({ reference, title }: Job['issue']): string {
  const shown = displayReference(reference);
  return title === null ? shown : `${title} (${shown})`;
}

export function jobSubject(
  job: Pick<Job, 'kind' | 'issueKind' | 'pullRequest' | 'issue'>,
): string {
  return `${jobAction(job)} ${jobIssueText(job.issue)}`;
}

export function noteOf(job: Job): string | undefined {
  if (job.state === 'running') return job.lastAction ?? undefined;
  if (job.state === 'failed' || job.state === 'cancelled') {
    return job.failure ?? undefined;
  }
  return undefined;
}

function since(from: string, to: Date): string {
  return formatElapsed(to.getTime() - new Date(from).getTime());
}

export function runningForText(startedAt: string, now: Date): string {
  return `running for ${since(startedAt, now)}`;
}

function ranSinceQueued(job: Job): boolean {
  return (
    job.startedAt !== null &&
    job.finishedAt !== null &&
    new Date(job.startedAt).getTime() >= new Date(job.queuedAt).getTime()
  );
}

export function whenText(job: Job, now: Date): string {
  if (job.state === 'queued') return `queued ${formatAgo(job.queuedAt, now)}`;
  if (job.state === 'running') {
    return job.startedAt === null
      ? `queued ${formatAgo(job.queuedAt, now)}`
      : runningForText(job.startedAt, now);
  }
  const ended = job.finishedAt ?? job.queuedAt;
  const ago = formatAgo(ended, now);
  if (!ranSinceQueued(job) || job.startedAt === null) return ago;
  return `${ago} · ${since(job.startedAt, new Date(ended))}`;
}

export function whenTooltip(job: Job): string {
  const lines = [`Queued ${formatDateTime(job.queuedAt)}`];
  if (job.startedAt !== null) {
    lines.push(`Started ${formatDateTime(job.startedAt)}`);
  }
  if (job.finishedAt !== null) {
    lines.push(`Ended ${formatDateTime(job.finishedAt)}`);
  }
  return lines.join('\n');
}

export function whenTime(job: Job): string {
  if (job.state === 'running') return job.startedAt ?? job.queuedAt;
  if (job.state === 'queued') return job.queuedAt;
  return job.finishedAt ?? job.queuedAt;
}

export function jobPath(id: number): string {
  return `${JOBS_PATH}/${String(id)}`;
}

export const JOB_TABLE_MIN_WIDTH = '860px';

export function jobColumns(showProject: boolean): ShownColumn[] {
  return shownColumns([
    { label: 'Issue', width: 40 },
    { label: 'Project', width: 12, shown: showProject },
    { label: 'State', width: 11 },
    { label: 'Agent', width: 10 },
    { label: 'Runner', width: 9 },
    { label: 'Started by', width: 8 },
    { label: 'When', width: 10 },
  ]);
}
