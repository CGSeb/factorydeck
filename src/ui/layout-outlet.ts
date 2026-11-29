import { useOutletContext } from 'react-router';
import type { ProjectOption } from '../projects/label.ts';

export interface LayoutOutletContext {
  projectRemoved: (slug: string) => void;
  projects?: ProjectOption[] | undefined;
}

const NO_PROJECTS: ProjectOption[] = [];

function useLayoutContext(): LayoutOutletContext | null | undefined {
  return useOutletContext<LayoutOutletContext | null | undefined>();
}

export function useProjectRemoved(): ((slug: string) => void) | undefined {
  return useLayoutContext()?.projectRemoved;
}

export function useProjectOptions(): ProjectOption[] {
  return useLayoutContext()?.projects ?? NO_PROJECTS;
}
