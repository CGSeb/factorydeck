import { isIssueKind } from '../git-host/kind.ts';
import { JOB_KINDS, type WaitingFor } from '../runners/job-types.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    (value as unknown[]).every((item) => typeof item === 'string')
  );
}

export function hasKindFields(value: Record<string, unknown>): boolean {
  const { commentUrl, pullRequest, issueKind } = value;
  return (
    (JOB_KINDS as readonly unknown[]).includes(value['kind']) &&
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
  const { agent } = value;
  return (
    (agent === null || typeof agent === 'string') &&
    isTextList(value['labels']) &&
    typeof value['project'] === 'boolean'
  );
}

export function isWaitingOn(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    (value as unknown[]).every(
      (item) => typeof item === 'number' && Number.isInteger(item),
    )
  );
}

export function waitingSubject(
  waiting: WaitingFor,
  projectName: string,
): string {
  if (waiting.project) return `Waiting for a runner that takes ${projectName}`;
  return waiting.agent === null
    ? `Waiting for a runner with the labels ${waiting.labels.join(', ')}`
    : `Waiting for a runner with ${waiting.agent}`;
}
