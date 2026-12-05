import type {
  ProjectAutomation,
  ProjectMilestone,
} from '../team/project-types.ts';
import { isWaitingFor } from './job-shape.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumberOrNull(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

export function isAutomation(value: unknown): value is ProjectAutomation {
  if (!isRecord(value)) return false;
  const { milestone, runnerLabels, priorityLabels } = value;
  return (
    typeof value['autoBuild'] === 'boolean' &&
    typeof value['autoFix'] === 'boolean' &&
    (milestone === null || typeof milestone === 'string') &&
    isNumberOrNull(value['maxRunning']) &&
    Array.isArray(runnerLabels) &&
    runnerLabels.every((label) => typeof label === 'string') &&
    Array.isArray(priorityLabels) &&
    priorityLabels.every((label) => typeof label === 'string') &&
    isNumberOrNull(value['parallelWorkers']) &&
    isWaitingFor(value['waitingFor'])
  );
}

export function isMilestone(value: unknown): value is ProjectMilestone {
  return (
    isRecord(value) &&
    typeof value['title'] === 'string' &&
    (value['state'] === 'open' || value['state'] === 'closed') &&
    (value['dueOn'] === null || typeof value['dueOn'] === 'string')
  );
}
