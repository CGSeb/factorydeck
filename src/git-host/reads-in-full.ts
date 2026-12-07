import type { GitHostKind } from '../team/host-cli.ts';
import { STAGE_LABEL_KEYS, type StageLabels } from './outcome.ts';
import type { ProjectState } from './store.ts';

export function readsInFull(
  state: ProjectState | undefined,
  gitHost: GitHostKind,
  repository: string,
): boolean {
  return (
    state?.gitHost !== gitHost ||
    state.repository !== repository ||
    !state.outcomeSettings ||
    !state.historyRead ||
    !state.fixRead ||
    !state.stateEventsRead ||
    !state.bodyClosesRead ||
    !state.milestonesRead ||
    !state.assigneesRead ||
    !state.blockersRead ||
    !state.readyRead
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
