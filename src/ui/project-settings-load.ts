import { useRef, useState } from 'react';
import type {
  ListedProject,
  LoadProjects,
  ProjectsView,
} from './projects-api.ts';
import { useRefreshing } from './skills-api.ts';

export interface Settings {
  view: ProjectsView | undefined;
  project: ListedProject | undefined;
  onSaved: (project: ListedProject) => void;
  reload: () => void;
}

export function useSettings(
  loadProjects: LoadProjects,
  slug: string,
): Settings {
  const saves = useRef(0);
  const [version, setVersion] = useState(0);
  const loaded = useRefreshing(
    `project-settings:${String(version)}`,
    async () => {
      const view = await loadProjects();
      return view && { view, version, refreshSeconds: view.refreshSeconds };
    },
    'projects',
  );
  const view = loaded?.view;
  const [saved, setSaved] = useState<{
    version: number;
    project: ListedProject;
  }>();
  const found =
    view?.status === 'ok'
      ? view.projects.find((project) => project.slug === slug)
      : undefined;
  const project =
    saved !== undefined &&
    loaded !== undefined &&
    loaded.version < saved.version &&
    saved.project.slug === slug
      ? saved.project
      : found;
  const onSaved = (next: ListedProject): void => {
    saves.current += 1;
    setSaved({ version: saves.current, project: next });
    setVersion(saves.current);
  };
  const reload = (): void => {
    saves.current += 1;
    setVersion(saves.current);
  };
  return { view, project, onSaved, reload };
}
