import type { GitHostKind } from '../team/host-cli.ts';
import { STAGE_LABEL_KEYS, type StageLabels } from './outcome.ts';
import type { ProjectState } from './store.ts';

const READ_FLAGS = [
  'outcomeSettings',
  'historyRead',
  'fixRead',
  'stateEventsRead',
  'bodyClosesRead',
  'milestonesRead',
  'assigneesRead',
  'blockersRead',
  'readyRead',
  'reportTextsRead',
  'flowHistoryRead',
] as const satisfies readonly (keyof ProjectState)[];

export function readsInFull(
  state: ProjectState | undefined,
  gitHost: GitHostKind,
  repository: string,
): boolean {
  return (
    state?.gitHost !== gitHost ||
    state.repository !== repository ||
    READ_FLAGS.some((flag) => !state[flag])
  );
}

export function flowMappingChanged(
  state: ProjectState | undefined,
  labels: StageLabels,
): boolean {
  const stored = state?.stageLabels ?? null;
  return (
    stored === null ||
    STAGE_LABEL_KEYS.some((key) => stored[key] !== labels[key])
  );
}
