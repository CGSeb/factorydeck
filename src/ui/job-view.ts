import { agentLabel } from '../sessions/types.ts';
import { ENDED_STATES, OPEN_STATES } from '../runners/job-types.ts';
import {
  MISSING,
  formatClock,
  formatDateTime,
  formatDay,
  formatElapsed,
  formatTokens,
} from './format.ts';
import type { Job, JobRunItem, RunEventItem } from './job-api.ts';
import { waitingSubject } from './job-shape.ts';
import {
  ACTIVE_REFRESH_SECONDS,
  type HeldText,
  JOBS_PATH,
  heldText,
  resumeText,
} from './jobs-view.ts';

export const JOB_NOT_FOUND = 'Job not found.';
export const BACK_LABEL = 'Jobs';
export const CANCEL = 'Cancel';
export const CANCELLING = 'Cancelling…';
export const RUN_AGAIN = 'Run again';
export const QUEUING = 'Queuing…';
export const CANCEL_TITLE = 'Cancel this job?';
export const CANCEL_TEXT =
  'A running agent is stopped. Its branch and pull request stay as they are.';
export const KEEP_IT = 'Keep it';
export const CANCEL_JOB = 'Cancel job';
export const OPEN_ITS_JOB = 'Open its job';
export const NO_OUTPUT_YET = 'No output yet.';
export const NO_OUTPUT = 'No output.';
export const NEW_OUTPUT = 'New output ↓';
export const RUN_PARAM = 'run';
export const EVENTS_PAGE = 500;
export const MAX_LINES = 5000;
export const EVENTS_POLL_MS = 2000;
export const STICK_PX = 24;

export function jobIdOf(value: string | undefined): number | undefined {
  if (value === undefined || !/^[1-9][0-9]*$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : undefined;
}

export function isOpen(job: Job): boolean {
  return OPEN_STATES.includes(job.state);
}

export function isEnded(job: Job): boolean {
  return ENDED_STATES.includes(job.state);
}

export function jobRefreshSeconds(job: Job, refreshSeconds: number): number {
  return isOpen(job) ? ACTIVE_REFRESH_SECONDS : refreshSeconds;
}

export function canCancel(job: Job): boolean {
  return isOpen(job) && !job.cancelRequested;
}

export function issueHref(job: Job): string {
  const params = new URLSearchParams({ project: job.project });
  return `/features/${encodeURIComponent(job.issue.reference)}?${params.toString()}`;
}

export function backHref(project: string | undefined): string {
  if (project === undefined) return JOBS_PATH;
  return `${JOBS_PATH}?${new URLSearchParams({ project }).toString()}`;
}

export function jobLead(job: Job): string {
  return [agentLabel(job.agent), job.model, job.effort, job.projectName]
    .filter((part) => part !== null && part !== '')
    .join(' · ');
}

export function startedBy(job: Job): string {
  if (job.auto) return 'started automatically';
  return `started by ${job.createdBy?.name ?? MISSING}`;
}

export function heldLine(job: Job): HeldText | undefined {
  const held = heldText(job);
  if (held === undefined) return undefined;
  return { shown: `${held.shown}.`, spoken: `${held.spoken}.` };
}

export function pausedLine(job: Job): string | undefined {
  const resume = resumeText(job);
  return resume === undefined
    ? undefined
    : `Paused on a usage limit. ${resume}.`;
}

export function waitingLine(job: Job): string | undefined {
  if (job.state !== 'queued' || job.waitingFor === null) return undefined;
  if (heldText(job) !== undefined) return undefined;
  return `${waitingSubject(job.waitingFor, job.projectName)}.`;
}

export interface Fact {
  label: string;
  value: string;
  time?: string | undefined;
  href?: string | undefined;
}

export interface RunFigures {
  waited: string;
  tokens: string;
  href: string | undefined;
}

export function runFigures(run: JobRunItem | undefined): RunFigures {
  const tokens = run?.tokens ?? null;
  const linked = tokens !== null && run?.sessionId != null;
  return {
    waited: run?.waitedMs == null ? MISSING : formatElapsed(run.waitedMs),
    tokens: tokens === null ? MISSING : formatTokens(tokens),
    href: linked
      ? `/sessions/${encodeURIComponent(run.sessionId ?? '')}`
      : undefined,
  };
}

export function summaryRun(
  job: Job,
  runs: readonly JobRunItem[],
): JobRunItem | undefined {
  return job.state === 'queued' ? undefined : runs.at(-1);
}

function timeFact(label: string, at: string | null): Fact {
  return at === null
    ? { label, value: MISSING }
    : { label, value: formatDateTime(at), time: at };
}

function durationOf(run: JobRunItem | undefined, now: Date): string {
  if (run === undefined) return MISSING;
  const end = run.endedAt === null ? now : new Date(run.endedAt);
  return formatElapsed(end.getTime() - new Date(run.startedAt).getTime());
}

export function jobFacts(
  job: Job,
  runs: readonly JobRunItem[],
  now: Date,
): Fact[] {
  const run = summaryRun(job, runs);
  return [
    ...runFacts(run, now),
    ...(run?.exitCode == null
      ? []
      : [{ label: 'Exit code', value: String(run.exitCode) }]),
    ...(job.state === 'failed' || job.state === 'cancelled'
      ? [{ label: REASON, value: job.failure ?? MISSING }]
      : []),
  ];
}

export const REASON = 'Reason';

function runFacts(run: JobRunItem | undefined, now: Date): Fact[] {
  const figures = runFigures(run);
  return [
    { label: 'Runner', value: run?.runner ?? MISSING },
    timeFact('Started', run?.startedAt ?? null),
    timeFact('Ended', run?.endedAt ?? null),
    { label: 'Duration', value: durationOf(run, now) },
    { label: 'Waited', value: figures.waited },
    { label: 'Tokens', value: figures.tokens, href: figures.href },
  ];
}

export interface RunTab {
  attempt: number;
  run: JobRunItem | undefined;
}

export const LIFE_OF_THE_JOB = 'Life of the job';

export interface LifeStep {
  label: 'Queued' | 'Running' | 'Ended';
  at: string | null;
  text: string;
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

function runningText(run: JobRunItem | undefined): string {
  if (run === undefined) return MISSING;
  return `${formatDateTime(run.startedAt)} · waited ${runFigures(run).waited}`;
}

export function lifeSteps(
  job: Job,
  runs: readonly JobRunItem[],
  run: JobRunItem | undefined,
): LifeStep[] {
  const queuedAt = queuedAtOf(job, runs, run);
  const endedAt = endedAtOf(job, run);
  return [
    { label: 'Queued', at: queuedAt, text: formatDateTime(queuedAt) },
    { label: 'Running', at: run?.startedAt ?? null, text: runningText(run) },
    { label: 'Ended', at: endedAt, text: formatDateTime(endedAt) },
  ];
}

export function currentStep(steps: readonly LifeStep[]): number {
  return steps.findLastIndex((step) => step.at !== null);
}

export function runTabs(job: Job, runs: readonly JobRunItem[]): RunTab[] {
  const tabs: RunTab[] = runs.map((run) => ({ attempt: run.attempt, run }));
  const last = runs.at(-1);
  if (job.state === 'queued' && last !== undefined) {
    tabs.push({ attempt: last.attempt + 1, run: undefined });
  }
  return tabs;
}

export function runParamOf(value: string | null): number | undefined {
  if (value === null || !/^[0-9]+$/.test(value)) return undefined;
  const attempt = Number(value);
  return Number.isSafeInteger(attempt) ? attempt : undefined;
}

export function selectedTab(
  tabs: readonly RunTab[],
  param: string | null,
): { tab: RunTab | undefined; invalid: boolean } {
  const latest = tabs.at(-1);
  if (param === null) return { tab: latest, invalid: false };
  const attempt = runParamOf(param);
  const tab = tabs.find(
    (item) => item.run !== undefined && item.attempt === attempt,
  );
  return tab === undefined
    ? { tab: latest, invalid: true }
    : { tab, invalid: false };
}

export function emptyOutput(job: Job, run: JobRunItem | undefined): string {
  return isEnded(job) || (run !== undefined && run.endedAt !== null)
    ? NO_OUTPUT
    : NO_OUTPUT_YET;
}

export function hiddenLine(count: number): string {
  return `${count.toLocaleString('en-US')} earlier lines not shown.`;
}

export function keepLast(
  kept: readonly RunEventItem[],
  added: readonly RunEventItem[],
): { lines: RunEventItem[]; dropped: number } {
  const all = [...kept, ...added];
  const dropped = Math.max(0, all.length - MAX_LINES);
  return { lines: dropped === 0 ? all : all.slice(dropped), dropped };
}

export function eventClock(time: string): string {
  return formatClock(new Date(time));
}

export function eventTooltip(time: string): string {
  return `${formatDay(time)}, ${formatClock(new Date(time))}`;
}
