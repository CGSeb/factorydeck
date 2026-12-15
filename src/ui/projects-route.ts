import { Fragment, type ReactElement, createElement } from 'react';
import { Route } from 'react-router';
import type { MaybeDefaultTokensSources } from './default-tokens-state.ts';
import type { MaybeGithubAppSources } from './github-app-api.ts';
import { useBannerReread, useProjectChanges } from './layout-outlet.ts';
import type {
  AddProject,
  LoadProjects,
  RemoveProject,
  SaveProject,
} from './projects-api.ts';
import { ProjectsPage, type ProjectsPageProps } from './ProjectsPage.tsx';
import type { ProjectSettingsSections } from './project-settings-sources.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';

function ProjectsRoutePage({
  addProject,
  ...props
}: ProjectsPageProps): ReactElement {
  return createElement(ProjectsPage, {
    ...props,
    ...useProjectChanges(addProject),
    onTokensChanged: useBannerReread(),
  });
}

export interface ProjectsSources
  extends
    ProjectSettingsSections,
    MaybeDefaultTokensSources,
    MaybeGithubAppSources {
  loadProjects?: LoadProjects | undefined;
  addProject?: AddProject | undefined;
  saveProject?: SaveProject | undefined;
  removeProject?: RemoveProject | undefined;
}

export function projectsRoute({
  loadProjects,
  addProject,
  saveProject,
  removeProject,
  loadDefaultTokens,
  saveDefaultToken,
  removeDefaultToken,
  loadGithubApp,
  startGithubApp,
  forgetGithubApp,
  ...sections
}: ProjectsSources): ReactElement | undefined {
  if (loadProjects === undefined) return undefined;
  return createElement(
    Fragment,
    null,
    createElement(Route, {
      path: 'projects',
      element: createElement(ProjectsRoutePage, {
        loadProjects,
        addProject,
        removeProject,
        loadDefaultTokens,
        saveDefaultToken,
        removeDefaultToken,
        loadGithubApp,
        startGithubApp,
        forgetGithubApp,
      }),
    }),
    saveProject !== undefined &&
      createElement(Route, {
        path: 'projects/:slug/*',
        element: createElement(ProjectSettingsPage, {
          loadProjects,
          saveProject,
          ...sections,
        }),
      }),
  );
}
