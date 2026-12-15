import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, within } from 'storybook/test';
import { pendingAutomation } from './automation-story.ts';
import { pendingTokenSave } from './git-host-token-fixtures.ts';
import { never } from './never.ts';
import { settingsContext } from './project-settings-context.ts';
import type { SettingsTab } from './project-settings-tabs.ts';
import { projectsResponse, someProjects } from './projects-list-fixtures.ts';
import { ProjectSettingsPanels } from './ProjectSettingsPanels.tsx';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';
import {
  customWorkItemRules,
  workItemRulesLoaderOf,
  workItemRulesView,
} from './work-item-rules-fixtures.ts';

const project = someProjects[1];
if (project === undefined) throw new Error('No project fixture');
const view = projectsResponse(someProjects);
if (view.status !== 'ok') throw new Error('No projects view');

function panelsAt(tab: SettingsTab) {
  return {
    tab,
    idOf: (shown: SettingsTab) => `settings-tab-${shown}`,
    panelIdOf: (shown: SettingsTab) => `settings-panel-${shown}`,
  };
}

const meta = {
  component: ProjectSettingsPanels,
  args: {
    project,
    context: { ...settingsContext(view, undefined), onReload: fn() },
    sources: {
      loadRoleRules: rulesLoaderOf(rulesView(customRules)),
      saveRoleRules: pendingRulesSave(),
      loadWorkItemRules: workItemRulesLoaderOf(
        workItemRulesView(customWorkItemRules),
      ),
      saveWorkItemRules: never,
      saveToken: pendingTokenSave(),
      removeToken: never,
      saveAutomation: pendingAutomation(),
    },
    saveProject: never,
    onSaved: fn(),
    changes: {
      onRulesChanged: fn(),
      onWorkItemRulesChanged: fn(),
      onGitHostChanged: fn(),
      onAutomationChanged: fn(),
      onTrackerChanged: fn(),
      onWebhookChanged: fn(),
      onGeneralChanged: fn(),
    },
    titleRef: createRef<HTMLHeadingElement>(),
    panels: panelsAt('general'),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects/billing-service', [
        { path: '/projects/:slug/*', element: <Story /> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPanels>;

export default meta;

type Story = StoryObj<typeof meta>;

async function shownCards(canvasElement: HTMLElement): Promise<string[]> {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole('tabpanel')).toHaveLength(1);
  return canvas
    .queryAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);
}

export const General: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByLabelText('Name');
    await expect(await shownCards(canvasElement)).toEqual(['General']);
  },
};

export const Rules: Story = {
  args: { panels: panelsAt('rules') },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('table');
    await expect(await shownCards(canvasElement)).toEqual([
      'Role rules',
      'Work item rules',
    ]);
    await expect(within(canvasElement).getByRole('tabpanel')).toHaveAttribute(
      'data-layout',
      'pair',
    );
  },
};

export const Integrations: Story = {
  args: { panels: panelsAt('integrations') },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByLabelText('Token');
    await expect(await shownCards(canvasElement)).toEqual(['Git host']);
  },
};

export const Automation: Story = {
  args: { panels: panelsAt('automation') },
  play: async ({ canvasElement }) => {
    await expect(await shownCards(canvasElement)).toEqual(['Automation']);
  },
};

export const NotificationsWithoutSources: Story = {
  args: { panels: panelsAt('notifications') },
  play: async ({ canvasElement }) => {
    await expect(await shownCards(canvasElement)).toEqual([]);
  },
};
