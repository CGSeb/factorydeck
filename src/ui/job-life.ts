import { MISSING, formatDateTime, formatElapsed } from './format.ts';
import type { Job, JobRunItem } from './job-api.ts';
import { CANCELLING, isEnded, runFigures, summaryRun } from './job-view.ts';

export const LIFE_OF_THE_JOB = 'Life of the job';
export const NOT_YET = 'not yet';

export type StepTone =
  'idle' | 'queued' | 'running' | 'cancelling' | 'succeeded' | 'failed';

export interface LifeStep {
  label: 'Queued' | 'Running' | 'Ended';
  title: string;
  at: string | null;
  text: string;
  tone: StepTone;
}

function queuedAtOf(
  job: Job,
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
): string | null {
  return run === undefined || run.id === summaryRun(job, runs)?.id
    ? job.queuedAt
    : run.queuedAt;
}

function endedAtOf(job: Job, run: JobRunItem | undefined): string | null {
  if (run !== undefined) return run.endedAt;
  return isEnded(job) ? job.finishedAt : null;
}

function isCancelling(
  job: Job,
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
): boolean {
  return (
    run !== undefined &&
    job.state === 'running' &&
    job.cancelRequested &&
    run.endedAt === null &&
    run.id === summaryRun(job, runs)?.id
  );
}

function previousRun(
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
): JobRunItem | undefined {
  if (run === undefined) return runs.at(-1);
  return runs[runs.findIndex((item) => item.id === run.id) - 1];
}

function notYetText(
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
): string {
  const previous = previousRun(runs, run);
  if (previous?.endedAt == null) return NOT_YET;
  const verb = previous.exitCode === 0 ? 'ended' : 'failed';
  return `${NOT_YET} · run ${String(previous.attempt)} ${verb} at ${formatDateTime(previous.endedAt)}`;
}

function queuedStep(at: string | null, run: JobRunItem | undefined): LifeStep {
  const waited = run === undefined ? MISSING : runFigures(run).waited;
  const text =
    at === null
      ? MISSING
      : waited === MISSING
        ? formatDateTime(at)
        : `${formatDateTime(at)} · waited ${waited}`;
  return {
    label: 'Queued',
    title: 'Queued',
    at,
    text,
    tone: at === null ? 'idle' : 'queued',
  };
}

function runningStep(
  run: JobRunItem | undefined,
  cancelling: boolean,
  now: Date,
): LifeStep {
  if (run === undefined) {
    return {
      label: 'Running',
      title: 'Running',
      at: null,
      text: NOT_YET,
      tone: 'idle',
    };
  }
  const here = run.endedAt === null ? ' · here' : '';
  const end = run.endedAt === null ? now : new Date(run.endedAt);
  const since = formatElapsed(
    end.getTime() - new Date(run.startedAt).getTime(),
  );
  return {
    label: 'Running',
    title: `${cancelling ? CANCELLING : 'Running'}${here}`,
    at: run.startedAt,
    text: cancelling
      ? `waiting for ${run.runner} to stop the agent`
      : `run ${String(run.attempt)} · since ${formatDateTime(run.startedAt)} · ${since}`,
    tone: cancelling ? 'cancelling' : 'running',
  };
}

function endedTone(job: Job, run: JobRunItem | undefined): StepTone {
  const succeeded =
    run === undefined ? job.state === 'succeeded' : run.exitCode === 0;
  return succeeded ? 'succeeded' : 'failed';
}

export function lifeSteps(
  job: Job,
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
  now: Date,
): LifeStep[] {
  const endedAt = endedAtOf(job, run);
  const cancelling = isCancelling(job, runs, run);
  const waitingText = cancelling
    ? 'once the runner stops'
    : notYetText(runs, run);
  return [
    queuedStep(queuedAtOf(job, runs, run), run),
    runningStep(run, cancelling, now),
    {
      label: 'Ended',
      title: 'Ended',
      at: endedAt,
      text: endedAt === null ? waitingText : formatDateTime(endedAt),
      tone: endedAt === null ? 'idle' : endedTone(job, run),
    },
  ];
}

export function currentStep(steps: readonly LifeStep[]): number {
  return steps.findLastIndex((step) => step.at !== null);
}
