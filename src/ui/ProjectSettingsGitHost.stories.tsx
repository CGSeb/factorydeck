import type { Meta, StoryObj } from '@storybook/react-vite';
import { chooseOption } from './components/select-test.ts';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  githubWithToken,
  savedToken,
  selfHostedUnknown,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import type { SaveToken } from './git-host-token-api.ts';
import type { ListedProject, LoadProjects } from './projects-api.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';
import { afterRefreshes } from './story-gate.ts';

function refreshing(
  project: ListedProject,
  secretKey = true,
  refreshSeconds = 0.05,
): LoadProjects {
  return () =>
    Promise.resolve({
      status: 'ok',
      refreshSeconds,
      secretKey,
      projects: [project],
      pendingRemotes: [],
      noRemote: null,
    });
}

const meta = {
  component: ProjectSettingsPage,
  args: {
    loadProjects: refreshing(githubWithToken),
    saveProject: pendingSave(),
    saveToken: fn(tokenSaverOf(savedToken)),
    removeToken: fn(tokenRemoverOf({ status: 'removed' })),
  },
  decorators: [
    (Story, { parameters }) =>
      memoryDataRouter(
        typeof parameters['entry'] === 'string'
          ? parameters['entry']
          : '/projects/billing-service/integrations',
        [
          { path: '/projects/:slug/*', element: <Story /> },
          { path: '/projects', element: <p>Project list</p> },
        ],
      ),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AfterGeneral: Story = {
  name: 'Git host: first in Integrations, and the refresh keeps a typed token',
  args: { loadProjects: fn(refreshing(githubWithToken)) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: 'Git host' });
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['Git host']);
    await userEvent.type(canvas.getByLabelText('Token'), 'ghp_example');
    await afterRefreshes([args.loadProjects]);
    await expect(canvas.getByLabelText('Token')).toHaveValue('ghp_example');
  },
};

export const RefreshKeepsHost: Story = {
  name: 'Git host: the refresh keeps a changed select',
  args: { loadProjects: fn(refreshing(selfHostedUnknown)) },
  parameters: { entry: '/projects/atlas/integrations' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const select = await canvas.findByLabelText('Host');
    await chooseOption(select, 'gitlab');
    await afterRefreshes([args.loadProjects]);
    await expect(canvas.getByLabelText('Host')).toHaveAttribute(
      'data-value',
      'gitlab',
    );
  },
};

function tokenServer() {
  let stored = githubWithToken;
  return {
    loadProjects: () => refreshing(stored, true, 3600)(),
    saveToken: fn<SaveToken>(() => {
      if (savedToken.status === 'saved') {
        stored = { ...stored, ...savedToken.token };
      }
      return Promise.resolve(savedToken);
    }),
  };
}

export const SaveKeepsGeneralEdits: Story = {
  name: 'Git host: saving the token leaves the edits of General alone',
  args: tokenServer(),
  parameters: { entry: '/projects/billing-service' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Billing core');
    await userEvent.click(canvas.getByRole('tab', { name: 'Integrations' }));
    await userEvent.type(canvas.getByLabelText('Token'), 'ghp_example');
    await userEvent.click(canvas.getByRole('button', { name: 'Save token' }));
    await expect(
      await canvas.findByText(
        'Token checked: main has docs/agents/factory.yml.',
      ),
    ).toBeVisible();
    await expect(canvas.getByText(/^Token set on/)).toHaveTextContent(
      'Token set on 12 Mar 2026 by Grace',
    );
    await userEvent.click(
      canvas.getByRole('tab', { name: 'General, unsaved changes' }),
    );
    await expect(canvas.getByLabelText('Name')).toHaveValue('Billing core');
  },
};

export const NoSecretKeyFromList: Story = {
  name: 'Git host: secretKey false in the list shows the no-key state',
  args: { loadProjects: refreshing(githubWithToken, false, 3600) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'Set FACTORYDECK_SECRET_KEY on the server to store tokens.',
      ),
    ).toBeVisible();
  },
};

export const LeaveWithTypedToken: Story = {
  name: 'Leave prompt: a typed token asks Leave without saving the token?',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText('Token'), 'ghp_example');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    const dialog = await canvas.findByRole('dialog', {
      name: 'Leave without saving the token?',
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(canvas.getByLabelText('Token')).toHaveValue('ghp_example');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    await userEvent.click(
      within(await canvas.findByRole('dialog')).getByRole('button', {
        name: 'Leave',
      }),
    );
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};

export const LeaveWithChangedHost: Story = {
  name: 'Leave prompt: a changed select counts as a change',
  args: { loadProjects: refreshing(selfHostedUnknown, true, 3600) },
  parameters: { entry: '/projects/atlas/integrations' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseOption(await canvas.findByLabelText('Host'), 'github');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    await expect(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the token?',
      }),
    ).toBeVisible();
  },
};

export const LeaveWithoutChanges: Story = {
  name: 'Leave prompt: none once the token is saved',
  args: { loadProjects: refreshing(githubWithToken, true, 3600) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText('Token'), 'ghp_example');
    await userEvent.click(canvas.getByRole('button', { name: 'Save token' }));
    await canvas.findByText('Token checked: main has docs/agents/factory.yml.');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

const withRules = {
  loadProjects: refreshing(githubWithToken, true, 3600),
  loadRoleRules: rulesLoaderOf(rulesView(customRules, 3600)),
  saveRoleRules: pendingRulesSave(),
};

async function renameFirstRule(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  const rules = await canvas.findByRole('table');
  const field = within(rules).getAllByLabelText(/^Name of rule \d+$/)[0];
  if (field === undefined) throw new Error('No rule');
  await userEvent.type(field, 'x');
}

async function leaveQuestion(canvasElement: HTMLElement): Promise<string> {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
  const dialog = await canvas.findByRole('dialog');
  return within(dialog).getByRole('heading').textContent;
}

export const LeaveTokenWithRules: Story = {
  name: 'Leave prompt with both sections: only the token changed asks about the token',
  args: withRules,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText('Token'), 'ghp_example');
    await expect(
      await canvas.findByRole('tab', { name: 'Integrations, unsaved changes' }),
    ).toBeVisible();
    await expect(canvas.getByRole('tab', { name: 'Rules' })).toBeVisible();
    await expect(await leaveQuestion(canvasElement)).toBe(
      'Leave without saving the token?',
    );
  },
};

export const LeaveRulesOnly: Story = {
  name: 'Leave prompt with both sections: only the rules changed asks about the rules',
  args: withRules,
  parameters: { entry: '/projects/billing-service/rules' },
  play: async ({ canvasElement }) => {
    await renameFirstRule(canvasElement);
    await expect(await leaveQuestion(canvasElement)).toBe(
      'Leave without saving the rules?',
    );
  },
};

export const LeaveRulesAndToken: Story = {
  name: 'Leave prompt with both sections: both changed asks about the rules',
  args: withRules,
  parameters: { entry: '/projects/billing-service/rules' },
  play: async ({ canvasElement }) => {
    await renameFirstRule(canvasElement);
    await userEvent.click(
      within(canvasElement).getByRole('tab', { name: 'Integrations' }),
    );
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await userEvent.type(
      within(canvasElement).getByLabelText('Token'),
      'ghp_example',
    );
    await expect(await leaveQuestion(canvasElement)).toBe(
      'Leave without saving the rules?',
    );
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Leave' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};
