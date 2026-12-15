// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';
import {
  pendingProjects,
  projectsLoaderOf,
  projectsResponse,
  someProjects,
} from './projects-list-fixtures.ts';
import type { ListedProject, LoadProjects } from './projects-api.ts';
import { PROJECTS_REFUSED } from './projects-view.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { LEAVE_QUESTION } from './rules-rows.ts';

const first = someProjects[0];
if (first === undefined) throw new Error('No project fixture');
const atlas: ListedProject = { ...first, tokenSource: 'default' };

function renderAt(
  entry: string,
  loadProjects: LoadProjects = projectsLoaderOf(projectsResponse([atlas])),
) {
  const router = createMemoryRouter(
    [
      {
        path: '/projects/:slug/*',
        element: (
          <ProjectSettingsPage
            loadProjects={loadProjects}
            saveProject={() => new Promise(() => undefined)}
            loadRoleRules={rulesLoaderOf(rulesView(customRules))}
            saveRoleRules={pendingRulesSave()}
          />
        ),
      },
      { path: '/projects', element: <p>Project list</p> },
    ],
    { initialEntries: [entry] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

function selectedTab(): string | null {
  return screen.getByRole('tab', { selected: true }).getAttribute('aria-label');
}

function shownPanel(): HTMLElement {
  const panels = screen.getAllByRole('tabpanel');
  expect(panels).toHaveLength(1);
  return panels[0] as HTMLElement;
}

async function loaded(): Promise<void> {
  await screen.findByRole('heading', { level: 1, name: 'atlas' });
  await screen.findByText(atlas.remote, { exact: false });
}

describe('ProjectSettingsPage tabs', () => {
  afterEach(cleanup);

  it('opens Rules from its path', async () => {
    const router = renderAt('/projects/atlas/rules');
    await loaded();
    expect(selectedTab()).toBe('Rules');
    expect(
      within(shownPanel()).getByRole('heading', {
        level: 2,
        name: 'Role rules',
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'General' }),
    ).toBeNull();
    expect(router.state.location.pathname).toBe('/projects/atlas/rules');
  });

  it('keeps the trailing slash of a tab path', async () => {
    const router = renderAt('/projects/atlas/integrations/');
    await loaded();
    expect(selectedTab()).toBe('Integrations');
    expect(router.state.location.pathname).toBe(
      '/projects/atlas/integrations/',
    );
  });

  it.each([
    '/projects/atlas/nope',
    '/projects/atlas/Rules',
    '/projects/atlas/rules/x',
  ])(
    'lands %s on General at the project path, without a new entry',
    async (entry) => {
      const router = renderAt(`${entry}?project=atlas`);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/projects/atlas');
      });
      expect(router.state.historyAction).toBe('REPLACE');
      expect(router.state.location.search).toBe('?project=atlas');
      await loaded();
      expect(selectedTab()).toBe('General');
      expect(
        within(shownPanel()).getByRole('heading', {
          level: 2,
          name: 'General',
        }),
      ).toBeTruthy();
    },
  );

  it('keeps an unsaved role rule across tabs without the leave prompt, and still prompts when leaving', async () => {
    const router = renderAt('/projects/atlas/rules?project=atlas');
    await loaded();
    const name = await screen.findByDisplayValue('implementer');
    fireEvent.change(name, { target: { value: 'builder' } });
    await screen.findByRole('tab', { name: 'Rules, unsaved changes' });
    fireEvent.click(screen.getByRole('tab', { name: 'General' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/atlas');
    });
    expect(router.state.location.search).toBe('?project=atlas');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(selectedTab()).toBe('General');
    fireEvent.click(
      screen.getByRole('tab', { name: 'Rules, unsaved changes' }),
    );
    await waitFor(() => {
      expect(selectedTab()).toBe('Rules, unsaved changes');
    });
    expect(screen.getByDisplayValue('builder')).toBe(name);
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/projects/atlas');
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => {
      await router.navigate('/projects');
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(LEAVE_QUESTION)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/projects/atlas');
  });

  it('pushes one entry per tab change and none for the selected tab', async () => {
    const router = renderAt('/projects/atlas');
    await loaded();
    const key = router.state.location.key;
    fireEvent.click(screen.getByRole('tab', { name: 'General' }));
    expect(router.state.location.key).toBe(key);
    fireEvent.click(screen.getByRole('tab', { name: 'Automation' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/atlas/automation');
    });
    expect(router.state.historyAction).toBe('PUSH');
    await act(async () => {
      await router.navigate(-1);
    });
    expect(selectedTab()).toBe('General');
  });

  it('moves through the tabs by keyboard, wrapping around', async () => {
    const router = renderAt('/projects/atlas');
    await loaded();
    const general = screen.getByRole('tab', { name: 'General' });
    expect(general.getAttribute('tabindex')).toBe('0');
    expect(
      screen.getByRole('tab', { name: 'Rules' }).getAttribute('tabindex'),
    ).toBe('-1');
    general.focus();
    fireEvent.keyDown(general, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(
        '/projects/atlas/notifications',
      );
    });
    expect(document.activeElement).toBe(
      screen.getByRole('tab', { name: 'Notifications' }),
    );
    fireEvent.keyDown(document.activeElement as HTMLElement, {
      key: 'ArrowRight',
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/projects/atlas');
    });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    await waitFor(() => {
      expect(selectedTab()).toBe('Notifications');
    });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    await waitFor(() => {
      expect(selectedTab()).toBe('General');
    });
    fireEvent.keyDown(document.activeElement as HTMLElement, {
      key: 'ArrowDown',
    });
    await waitFor(() => {
      expect(selectedTab()).toBe('Rules');
    });
    const tab = screen.getByRole('tab', { name: 'Rules' });
    expect(tab.getAttribute('aria-controls')).toBe(shownPanel().id);
    expect(shownPanel().getAttribute('aria-labelledby')).toBe(tab.id);
  });

  it('marks General when the name differs from the project', async () => {
    renderAt('/projects/atlas');
    await loaded();
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Atlas 2' },
    });
    expect(
      await screen.findByRole('tab', { name: 'General, unsaved changes' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'atlas' },
    });
    expect(await screen.findByRole('tab', { name: 'General' })).toBeTruthy();
  });

  it('badges Integrations only when no token stands in', async () => {
    renderAt(
      '/projects/atlas',
      projectsLoaderOf(projectsResponse([{ ...atlas, tokenSource: null }])),
    );
    await loaded();
    expect(
      screen.getByRole('tab', { name: 'Integrations, no git host token' }),
    ).toBeTruthy();
    cleanup();
    renderAt('/projects/atlas');
    await loaded();
    expect(screen.getByRole('tab', { name: 'Integrations' })).toBeTruthy();
  });

  it('shows the tabs without panels or signs while the list loads', () => {
    renderAt('/projects/atlas/integrations', pendingProjects());
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'General',
      'Rules',
      'Integrations',
      'Automation',
      'Notifications',
    ]);
    expect(
      screen.getByRole('tablist', { name: 'Project settings' }),
    ).toBeTruthy();
    expect(selectedTab()).toBe('Integrations');
    expect(tabs.every((tab) => !tab.hasAttribute('aria-controls'))).toBe(true);
    expect(screen.queryAllByRole('tabpanel')).toEqual([]);
  });

  it.each([
    [
      'refused',
      projectsLoaderOf({ status: 'refused', refreshSeconds: 60 }),
      PROJECTS_REFUSED,
    ],
    ['missing', projectsLoaderOf(projectsResponse([])), 'No project atlas.'],
  ])(
    'has no tab list when the list is %s',
    async (_case, loadProjects, message) => {
      renderAt('/projects/atlas/rules', loadProjects);
      await screen.findByText(message);
      expect(screen.queryByRole('tablist')).toBeNull();
    },
  );
});
