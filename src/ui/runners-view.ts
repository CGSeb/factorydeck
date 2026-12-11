import { formatCount, formatDateTime } from './format.ts';
import type { Tone } from './components/label-styles.ts';
import { jobIssueText, runningForText } from './jobs-view.ts';
import type { RunnerItem, RunningJob } from './runners-api.ts';
import { SOURCE_URL } from './source-url.ts';

export const RUNNERS_TITLE = 'Runners';
export const RUNNERS_PATH = '/runners';
export const ONLINE = 'Online';
export const NOT_RESPONDING = 'Not responding';
export const NO_AGENT = 'None';
export const NO_RUNNER = 'No runner yet.';
export const START_ONE = 'Start one in a container or a virtual machine with:';
export const OR_IN_DOCKER = 'Or run it in Docker: see ';
export const RUNNER_GUIDE = 'Running a runner in Docker';
export const RUNNER_GUIDE_URL = `${SOURCE_URL}/blob/main/docs/runner.md`;
export const REMOVE = 'Remove';
export const REMOVING = 'Removing…';
export const REMOVE_TEXT = 'It comes back if it asks for work again.';
export const UPDATE_AVAILABLE = 'Update available';
export const CANCELLING = 'Cancelling…';

export const KIND_LABELS: Record<RunningJob['kind'], string> = {
  build: 'Build',
  fix: 'Fix',
  answer: 'Answer',
  changes: 'Changes',
};

export function runnersSummary(runners: readonly RunnerItem[]): string {
  const online = runners.filter((runner) => runner.online).length;
  const total = runners.length;
  return `${formatCount(online)} online · ${formatCount(total)} runner${total === 1 ? '' : 's'}`;
}

export function freeSlotsText({
  busy,
  slots,
}: Pick<RunnerItem, 'busy' | 'slots'>): string | undefined {
  const free = Math.max(0, slots - busy);
  if (free === 0) return undefined;
  return `${formatCount(free)} of ${formatCount(slots)} slot${slots === 1 ? '' : 's'} free`;
}

export type RunningJobPhase = 'running' | 'paused' | 'cancelling';

export function runningJobPhase(job: RunningJob): RunningJobPhase {
  if (job.cancelRequested) return 'cancelling';
  return job.pausedUntil === null ? 'running' : 'paused';
}

export interface RunningJobStatus {
  text: string;
  tone: Tone | undefined;
}

export function runningJobStatus(job: RunningJob, now: Date): RunningJobStatus {
  switch (runningJobPhase(job)) {
    case 'cancelling':
      return { text: CANCELLING, tone: 'danger' };
    case 'paused':
      return {
        text: `Paused · Resumes ${formatDateTime(job.pausedUntil)}`,
        tone: 'warning',
      };
    case 'running':
      return { text: runningForText(job.startedAt, now), tone: undefined };
  }
}

export function runningJobSubject(job: RunningJob): string {
  return `${KIND_LABELS[job.kind]} ${jobIssueText(job.issue)}`;
}

export function runningJobHref(job: RunningJob): string {
  return `/jobs/${String(job.id)}`;
}

export function removable(runner: RunnerItem): boolean {
  return !runner.online && runner.busy === 0;
}

export function removeTitle(name: string): string {
  return `Remove ${name}?`;
}

export function runnerStartCommand(origin: string): string {
  return `factorydeck runner start ${origin}`;
}
