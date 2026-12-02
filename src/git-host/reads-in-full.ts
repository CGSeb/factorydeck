import type { GitHostKind } from '../team/host-cli.ts';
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
