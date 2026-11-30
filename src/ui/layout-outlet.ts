import { useOutletContext } from 'react-router';
import type { ProjectOption } from '../projects/label.ts';
import type { AddProject } from './projects-api.ts';

export interface LayoutOutletContext {
  projectAdded: () => void;
  projectRemoved: (slug: string) => void;
  projects?: ProjectOption[] | undefined;
}

const NO_PROJECTS: ProjectOption[] = [];

function useLayoutContext(): LayoutOutletContext | null | undefined {
  return useOutletContext<LayoutOutletContext | null | undefined>();
}

function announcing(
  addProject: AddProject,
  projectAdded: (() => void) | undefined,
): AddProject {
  return async (input) => {
    const outcome = await addProject(input);
    if (outcome.status === 'added') projectAdded?.();
    return outcome;
  };
}

export function useProjectChanges(addProject: AddProject | undefined): {
  addProject: AddProject | undefined;
  onRemoved: ((slug: string) => void) | undefined;
} {
  const context = useLayoutContext();
  return {
    addProject: addProject && announcing(addProject, context?.projectAdded),
    onRemoved: context?.projectRemoved,
  };
}

export function useProjectRemoved(): ((slug: string) => void) | undefined {
  return useLayoutContext()?.projectRemoved;
}

export function useProjectOptions(): ProjectOption[] {
  return useLayoutContext()?.projects ?? NO_PROJECTS;
}
