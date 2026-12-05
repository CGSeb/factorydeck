import type { Meta, StoryObj } from '@storybook/react-vite';
import { chooseOption } from './components/select-test.ts';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  githubWithToken,
  savedToken,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import type { LoadProjects } from './projects-api.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { LEAVE_QUESTION, SAVE_RULES } from './rules-rows.ts';
import { memoryDataRouter } from './story-router.ts';
import { afterRefreshes } from './story-gate.ts';
import {
  customWorkItemRules,
  workItemRulesServer,
  workItemRulesView,
} from './work-item-rules-fixtures.ts';

function refreshing(): LoadProjects {
  return () =>
    Promise.resolve({
      status: 'ok',
      refreshSeconds: 0.05,
      secretKey: true,
      projects: [githubWithToken],
      pendingRemotes: [],
      noRemote: null,
    });
}

const meta = {
  component: ProjectSettingsPage,
  args: {
    loadProjects: refreshing(),
    saveProject: pendingSave(),
    loadRoleRules: rulesLoaderOf(rulesView(customRules)),
    saveRoleRules: pendingRulesSave(),
    ...workItemRulesServer(customWorkItemRules),
    saveToken: tokenSaverOf(savedToken),
    removeToken: tokenRemoverOf({ status: 'removed' }),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects/billing-service', [
        { path: '/projects/:slug', element: <Story /> },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function sections(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const roles = await canvas.findByRole('region', { name: 'Role rules' });
  const workItems = canvas.getByRole('region', { name: 'Work item rules' });
  await within(roles).findByRole('table');
  await within(workItems).findByRole('table');
  return { canvas, roles: within(roles), workItems: within(workItems) };
}

async function retype(field: HTMLElement | undefined, value: string) {
  if (field === undefined) throw new Error('No field');
  await userEvent.clear(field);
  await userEvent.type(field, value);
}

export const AfterRoleRules: Story = {
  name: 'Work item rules: after Role rules, before Git host',
  play: async ({ canvasElement }) => {
    const { canvas } = await sections(canvasElement);
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['General', 'Role rules', 'Work item rules', 'Git host']);
  },
};

export const SavingOneKeepsTheOther: Story = {
  name: 'Saving the work item rules leaves the role rules edits alone',
  play: async ({ canvasElement }) => {
    const { canvas, roles, workItems } = await sections(canvasElement);
    await retype(roles.getAllByLabelText(/^Name of rule \d+$/)[0], 'maker');
    await retype(
      workItems.getAllByLabelText(/^Pattern of rule \d+$/)[0],
      '^feat/(\\d+)',
    );
    await userEvent.click(workItems.getByRole('button', { name: SAVE_RULES }));
    await expect(await workItems.findByText('Saved')).toBeVisible();
    await expect(
      workItems.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
    await expect(
      workItems.getAllByLabelText(/^Pattern of rule \d+$/)[0],
    ).toHaveValue('^feat/(\\d+)');
    await expect(roles.getAllByLabelText(/^Name of rule \d+$/)[0]).toHaveValue(
      'maker',
    );
    await expect(roles.getByRole('button', { name: SAVE_RULES })).toBeEnabled();
    await userEvent.click(canvas.getByRole('link', { name: /Projects/ }));
    const dialog = await canvas.findByRole('dialog', { name: LEAVE_QUESTION });
    await expect(dialog).toHaveAccessibleDescription(
      'Your changes to the role rules are lost.',
    );
  },
};

export const OnePromptForBoth: Story = {
  name: 'Unsaved changes in both rules sections: one leave prompt',
  play: async ({ canvasElement }) => {
    const { canvas, roles, workItems } = await sections(canvasElement);
    await retype(roles.getAllByLabelText(/^Name of rule \d+$/)[0], 'maker');
    await chooseOption(
      workItems.getByRole('combobox', { name: 'From of rule 1' }),
      'title',
    );
    await userEvent.click(canvas.getByRole('link', { name: /Projects/ }));
    await expect(
      await canvas.findAllByRole('dialog', { name: LEAVE_QUESTION }),
    ).toHaveLength(1);
    await expect(canvas.getByRole('dialog')).toHaveAccessibleDescription(
      'Your changes to the role rules and the work item rules are lost.',
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Leave' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};

export const RefreshSkipsUnsaved: Story = {
  name: 'The page refresh keeps the unsaved work item rules',
  args: {
    loadWorkItemRules: fn(() =>
      Promise.resolve(workItemRulesView(customWorkItemRules, 0.05)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const { workItems } = await sections(canvasElement);
    await retype(
      workItems.getAllByLabelText(/^Pattern of rule \d+$/)[0],
      '^feat/(\\d+)',
    );
    await afterRefreshes([args.loadWorkItemRules]);
    await waitFor(() =>
      expect(
        workItems.getAllByLabelText(/^Pattern of rule \d+$/)[0],
      ).toHaveValue('^feat/(\\d+)'),
    );
    await expect(
      workItems.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};
