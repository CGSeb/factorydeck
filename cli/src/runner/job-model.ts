import { isEffort, isModelName } from '../../../src/team/project-model.ts';
import type { Effort } from '../../../src/team/project-types.ts';
import { shownKind } from './job-kinds.ts';

export interface ModelChoice {
  model: string | null;
  effort: Effort | null;
}

export type ModelRead =
  { status: 'ok'; choice: ModelChoice } | { status: 'failed'; failure: string };

function shownValue(value: unknown): string {
  return shownKind(typeof value === 'string' ? value : JSON.stringify(value));
}

function invalid(field: 'model' | 'effort', value: unknown): ModelRead {
  return {
    status: 'failed',
    failure: `Invalid ${field} ${shownValue(value)}`,
  };
}

export function modelChoiceOf(run: {
  model?: unknown;
  effort?: unknown;
}): ModelRead {
  const model = run.model ?? null;
  const effort = run.effort ?? null;
  if (model !== null && !isModelName(model)) return invalid('model', model);
  if (effort !== null && !isEffort(effort)) return invalid('effort', effort);
  return { status: 'ok', choice: { model, effort } };
}
