import { useOutletContext } from 'react-router';
import type { ProjectOption } from '../projects/label.ts';
import type { RemoveToken } from './git-host-token-api.ts';
import type { AddProject } from './projects-api.ts';
import type { RunningJobs } from './sidebar-api.ts';

export interface LayoutOutletContext {
  projectAdded: () => void;
  projectRemoved: (slug: string) => void;
  tokenRemoved: () => void;
  projects?: ProjectOption[] | undefined;
  runningJobs?: RunningJobs | undefined;
}

export function runningFor(
  jobs: RunningJobs | undefined,
  project: string | undefined,
): number | undefined {
  return jobs !== undefined && jobs.project === project
    ? jobs.running
    : undefined;
}

export function useRunningJobs(
  project: string | undefined,
): number | undefined {
  return runningFor(useLayoutContext()?.runningJobs, project);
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

export function useAnnouncedTokenRemoval(
  removeToken: RemoveToken | undefined,
): RemoveToken | undefined {
  const tokenRemoved = useLayoutContext()?.tokenRemoved;
  return (
    removeToken &&
    (async (id) => {
      const outcome = await removeToken(id);
      if (outcome.status === 'removed') tokenRemoved?.();
      return outcome;
    })
  );
}

export function useBannerReread(): (() => void) | undefined {
  return useLayoutContext()?.tokenRemoved;
}

export function useProjectRemoved(): ((slug: string) => void) | undefined {
  return useLayoutContext()?.projectRemoved;
}

export function useProjectOptions(): ProjectOption[] {
  return useLayoutContext()?.projects ?? NO_PROJECTS;
}
