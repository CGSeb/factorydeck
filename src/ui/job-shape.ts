import { isIssueKind } from '../git-host/kind.ts';
import { parseReference } from '../issues/reference.ts';
import {
  JOB_KINDS,
  type Job,
  type JobKind,
  type WaitingFor,
} from '../runners/job-types.ts';
import { TRACKER_KINDS } from '../trackers/connection-types.ts';
import { kindLabel } from './trackers-view.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    (value as unknown[]).every((item) => typeof item === 'string')
  );
}

export function isJobKind(value: unknown): value is JobKind {
  return (JOB_KINDS as readonly unknown[]).includes(value);
}

export function hasKindFields(value: Record<string, unknown>): boolean {
  const { commentUrl, pullRequest, issueKind } = value;
  return (
    isJobKind(value['kind']) &&
    (issueKind === null || isIssueKind(issueKind)) &&
    isTextList(value['runsOn']) &&
    typeof value['auto'] === 'boolean' &&
    (commentUrl === null || typeof commentUrl === 'string') &&
    (pullRequest === null ||
      (typeof pullRequest === 'number' && Number.isInteger(pullRequest)))
  );
}

export function isWaitingFor(value: unknown): value is WaitingFor | null {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  const { agent, tracker } = value;
  return (
    (agent === null || typeof agent === 'string') &&
    isTextList(value['labels']) &&
    typeof value['project'] === 'boolean' &&
    (tracker === null || TRACKER_KINDS.some((kind) => kind === tracker))
  );
}

export function isJobIssue(value: unknown): value is Job['issue'] {
  if (!isRecord(value)) return false;
  const { number, reference, title } = value;
  return (
    (number === null ||
      (typeof number === 'number' && Number.isInteger(number))) &&
    typeof reference === 'string' &&
    parseReference(reference) !== null &&
    (title === null || typeof title === 'string')
  );
}

function isWaitingOn(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    (value as unknown[]).every(
      (item) => typeof item === 'number' && Number.isInteger(item),
    )
  );
}

export function hasWaitingOn(value: Record<string, unknown>): boolean {
  return (
    isWaitingOn(value['waitingOn']) && isTextList(value['waitingOnReferences'])
  );
}

export function waitingSubject(
  waiting: WaitingFor,
  projectName: string,
): string {
  if (waiting.project) return `Waiting for a runner that takes ${projectName}`;
  if (waiting.tracker !== null) {
    const secret = waiting.tracker === 'jira' ? 'API token' : 'API key';
    return `Waiting for a runner with a ${kindLabel(waiting.tracker)} ${secret}`;
  }
  return waiting.agent === null
    ? `Waiting for a runner with the labels ${waiting.labels.join(', ')}`
    : `Waiting for a runner with ${waiting.agent}`;
}
