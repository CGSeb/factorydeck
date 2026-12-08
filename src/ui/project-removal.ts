import { useRef, useState } from 'react';
import type {
  LoadProjects,
  RemoveProject,
  TeamProject,
  TokenSource,
} from './projects-api.ts';
import type { GitHostKind } from './git-host-token-api.ts';
import type { RemoveDialogState } from './RemoveProjectDialog.tsx';
import {
  type RemovalFocus,
  useFocusAfterRemoval,
  useRemovalFocus,
} from './removal-focus.ts';

export type ProjectRow = TeamProject & {
  sessions?: number;
  gitHost?: GitHostKind | null;
  tokenSet?: boolean;
  tokenSource?: TokenSource | null;
};

export interface Removal {
  project: TeamProject;
  sessions: number | undefined;
  state: RemoveDialogState;
}

async function countSessions(
  loadProjects: LoadProjects,
  id: number,
): Promise<number | undefined> {
  const view = await loadProjects();
  if (view?.status !== 'ok') return undefined;
  return view.projects.find((project) => project.id === id)?.sessions;
}

export function useRemoval(
  loadProjects: LoadProjects,
  removeProject: RemoveProject | undefined,
  onRemoved: (project: TeamProject) => void,
  onGone?: (id: number) => void,
): {
  removal: Removal | undefined;
  open: ((project: ProjectRow) => void) | undefined;
  close: () => void;
  confirm: (removal: Removal) => Promise<void>;
} {
  const [removal, setRemoval] = useState<Removal>();
  const inFlight = useRef(new Set<number>());
  function update(
    id: number,
    change: (current: Removal) => Removal | undefined,
  ): void {
    setRemoval((current) =>
      current?.project.id === id ? change(current) : current,
    );
  }
  function open(project: ProjectRow): void {
    setRemoval({
      project,
      sessions: project.sessions,
      state: inFlight.current.has(project.id) ? 'removing' : 'idle',
    });
    void countSessions(loadProjects, project.id).then((sessions) => {
      if (sessions !== undefined) {
        update(project.id, (current) => ({ ...current, sessions }));
      }
    });
  }
  async function confirm(current: Removal): Promise<void> {
    const { project } = current;
    if (removeProject === undefined || inFlight.current.has(project.id)) return;
    inFlight.current.add(project.id);
    setRemoval({ ...current, state: 'removing' });
    const outcome = await removeProject(project);
    inFlight.current.delete(project.id);
    if (outcome !== 'failed') onGone?.(project.id);
    if (outcome === 'removed') {
      update(project.id, () => undefined);
      onRemoved(project);
      return;
    }
    update(project.id, (latest) => ({ ...latest, state: outcome }));
  }
  return {
    removal,
    open: removeProject === undefined ? undefined : open,
    close: () => {
      setRemoval(undefined);
    },
    confirm,
  };
}

export function useFocusedRemoval(
  loadProjects: LoadProjects,
  removeProject: RemoveProject | undefined,
  shown: readonly ProjectRow[],
  onRemoved: (project: TeamProject) => void,
): { removal: ReturnType<typeof useRemoval>; focus: RemovalFocus } {
  const focus = useRemovalFocus();
  const removal = useRemoval(
    loadProjects,
    removeProject,
    onRemoved,
    focus.answered,
  );
  useFocusAfterRemoval(focus, shown, removal.removal?.project.id);
  return { removal, focus };
}
