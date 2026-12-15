import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';

type MemoryRouter = ReturnType<typeof createMemoryRouter>;
import {
  projectsLoaderOf,
  projectsResponse,
  someProjects,
} from './projects-list-fixtures.ts';
import type {
  ListedProject,
  LoadProjects,
  SaveProjectOutcome,
} from './projects-api.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');
export const atlas: ListedProject = { ...first, tokenSource: 'default' };

export function renderAt(
  entry: string,
  loadProjects: LoadProjects = projectsLoaderOf(projectsResponse([atlas])),
): MemoryRouter {
  const router = createMemoryRouter(
    [
      {
        path: '/projects/:slug/*',
        element: createElement(ProjectSettingsPage, {
          loadProjects,
          saveProject: () => new Promise<SaveProjectOutcome>(() => undefined),
          loadRoleRules: rulesLoaderOf(rulesView(customRules)),
          saveRoleRules: pendingRulesSave(),
        }),
      },
      { path: '/projects', element: createElement('p', null, 'Project list') },
    ],
    { initialEntries: [entry] },
  );
  render(createElement(RouterProvider, { router }));
  return router;
}

export function selectedTab(): string | null {
  return screen.getByRole('tab', { selected: true }).getAttribute('aria-label');
}

export async function loaded(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'atlas' });
  await screen.findByText(atlas.remote, { exact: false });
}
