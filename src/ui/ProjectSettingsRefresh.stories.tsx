import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { SAVE, SAVED } from './project-settings-form.ts';
import type {
  ListedProject,
  LoadProjects,
  ProjectsView,
  SaveProject,
} from './projects-api.ts';
import {
  pendingProjects,
  pendingSave,
  someProjects,
} from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesView,
} from './role-rules-fixtures.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';

function projectAt(index: number): ListedProject {
  const project = someProjects[index];
  if (project === undefined) throw new Error('No project fixture');
  return project;
}

const atlas = projectAt(0);

const meta = {
  component: ProjectSettingsPage,
  args: {
    loadProjects: pendingProjects(),
    saveProject: pendingSave(),
  },
  decorators: [
    (Story, { parameters }) =>
      memoryDataRouter(
        typeof parameters['entry'] === 'string'
          ? parameters['entry']
          : '/projects/atlas',
        [{ path: '/projects/:slug/*', element: <Story /> }],
      ),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function rename(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  const field = await canvas.findByLabelText('Name');
  await userEvent.clear(field);
  await userEvent.type(field, name);
  return canvas;
}

const staleRefresh = storyGate();

function staleServer(): {
  loadProjects: LoadProjects & { calls: () => number };
  saveProject: SaveProject;
} {
  staleRefresh.close();
  let stored = atlas;
  let calls = 0;
  const view = (project: ListedProject): ProjectsView => ({
    status: 'ok',
    refreshSeconds: 0.02,
    secretKey: true,
    projects: [project],
    pendingRemotes: [],
    noRemote: null,
  });
  const loadProjects = async (): Promise<ProjectsView> => {
    calls += 1;
    const sent = stored;
    if (calls === 2) await staleRefresh.passed();
    return view(sent);
  };
  return {
    loadProjects: Object.assign(loadProjects, { calls: () => calls }),
    saveProject: (_id, changes) => {
      stored = { ...stored, ...changes };
      return Promise.resolve({ status: 'saved', project: stored } as const);
    },
  };
}

const stale = staleServer();

export const SavedOverStaleRefresh: Story = {
  name: 'Saved: a refresh sent before the save does not bring the old name back',
  args: stale,
  play: async ({ canvasElement }) => {
    const canvas = await rename(canvasElement, 'Atlas tools');
    await waitFor(() => expect(stale.loadProjects.calls()).toBe(2));
    await userEvent.click(canvas.getByRole('button', { name: SAVE }));
    await expect(await canvas.findByText(SAVED)).toBeVisible();
    const titles = new Set<string>();
    const names = new Set<string>();
    const look = (): void => {
      titles.add(canvas.getByRole('heading', { level: 1 }).textContent);
      names.add(canvas.getByLabelText<HTMLInputElement>('Name').value);
    };
    const observer = new MutationObserver(look);
    observer.observe(canvasElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    staleRefresh.open();
    await waitFor(() =>
      expect(stale.loadProjects.calls()).toBeGreaterThanOrEqual(4),
    );
    look();
    observer.disconnect();
    await expect([...titles]).toEqual(['Atlas tools']);
    await expect([...names]).toEqual(['Atlas tools']);
  },
};

const changed = storyGate();

function changingLoader(): LoadProjects {
  return heldAfterFirst(changed, (call) => ({
    status: 'ok',
    refreshSeconds: 0.05,
    secretKey: true,
    projects: [
      call === 1
        ? atlas
        : { ...atlas, name: 'Atlas core', remote: 'github.com/example/atlas' },
    ],
    pendingRemotes: [],
    noRemote: null,
  }));
}

export const RefreshKeepsEdits: Story = {
  args: { loadProjects: changingLoader() },
  play: async ({ canvasElement }) => {
    const canvas = await rename(canvasElement, 'Atlas tools');
    changed.open();
    await expect(
      await canvas.findByRole('heading', { level: 1, name: 'Atlas core' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveValue('Atlas tools');
    await expect(canvas.getByLabelText('Git remote')).toHaveValue(
      'github.com/example/atlas',
    );
  },
};

function refreshingProjects(): LoadProjects {
  return () =>
    Promise.resolve({
      status: 'ok',
      refreshSeconds: 0.05,
      secretKey: true,
      projects: [atlas],
      pendingRemotes: [],
      noRemote: null,
    });
}

export const RoleRulesAfterGeneral: Story = {
  name: 'Role rules: first in Rules, kept with unsaved changes while the page refreshes',
  parameters: { entry: '/projects/atlas/rules' },
  args: {
    loadProjects: fn(refreshingProjects()),
    loadRoleRules: fn(() => Promise.resolve(rulesView(customRules, 0.05))),
    saveRoleRules: pendingRulesSave(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const rules = await canvas.findByRole('table');
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['Role rules']);
    const field = within(rules).getAllByLabelText(/^Name of rule \d+$/)[0];
    if (field === undefined) throw new Error('No rule');
    await userEvent.clear(field);
    await userEvent.type(field, 'maker');
    await afterRefreshes([args.loadProjects, args.loadRoleRules]);
    await expect(
      within(rules).getAllByLabelText(/^Name of rule \d+$/)[0],
    ).toHaveValue('maker');
    await expect(
      canvas.getByRole('button', { name: 'Save rules' }),
    ).toBeEnabled();
  },
};
