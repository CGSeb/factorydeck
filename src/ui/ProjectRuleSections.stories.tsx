import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { ProjectRuleSections } from './ProjectRuleSections.tsx';
import {
  defaultRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { rulesFrame, storyProject } from './role-rules-story.ts';
import {
  defaultWorkItemRules,
  recordingWorkItemSave,
  workItemRulesLoaderOf,
  workItemRulesView,
} from './work-item-rules-fixtures.ts';

const meta = {
  component: ProjectRuleSections,
  args: {
    project: storyProject,
    sources: {
      loadRoleRules: rulesLoaderOf(rulesView(defaultRules)),
      saveRoleRules: pendingRulesSave(),
      loadWorkItemRules: workItemRulesLoaderOf(
        workItemRulesView(defaultWorkItemRules),
      ),
      saveWorkItemRules: recordingWorkItemSave().save,
    },
    reload: 0,
    onRulesChanged: fn(),
    onWorkItemRulesChanged: fn(),
  },
  decorators: [rulesFrame],
} satisfies Meta<typeof ProjectRuleSections>;

export default meta;

type Story = StoryObj<typeof meta>;

function headings(canvasElement: HTMLElement): (string | null)[] {
  return within(canvasElement)
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);
}

export const BothSections: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('table');
    await expect(headings(canvasElement)).toEqual([
      'Role rules',
      'Work item rules',
    ]);
  },
};

export const WorkItemRulesOnly: Story = {
  args: {
    sources: {
      loadWorkItemRules: workItemRulesLoaderOf(
        workItemRulesView(defaultWorkItemRules),
      ),
      saveWorkItemRules: recordingWorkItemSave().save,
    },
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('table');
    await expect(headings(canvasElement)).toEqual(['Work item rules']);
  },
};
