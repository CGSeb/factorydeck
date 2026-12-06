import type {
  ProjectAutomation,
  ProjectMilestone,
} from '../team/project-types.ts';
import { isEffort } from '../team/project-model.ts';
import { isWaitingFor } from './job-shape.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNumberOrNull(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

function isStringList(value: unknown): boolean {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isModelChoice(value: Record<string, unknown>): boolean {
  return (
    (value['model'] === null || typeof value['model'] === 'string') &&
    (value['effort'] === null || isEffort(value['effort'])) &&
    typeof value['agent'] === 'string'
  );
}

export function isAutomation(value: unknown): value is ProjectAutomation {
  if (!isRecord(value)) return false;
  const { milestone } = value;
  return (
    typeof value['autoBuild'] === 'boolean' &&
    typeof value['autoFix'] === 'boolean' &&
    (milestone === null || typeof milestone === 'string') &&
    isNumberOrNull(value['maxRunning']) &&
    isStringList(value['runnerLabels']) &&
    isStringList(value['priorityLabels']) &&
    isModelChoice(value) &&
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
