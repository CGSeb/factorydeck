import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { WORK_ITEM_SOURCES } from '../roles/default-work-items.ts';
import { rulesFrame, storyProject } from './role-rules-story.ts';
import { RulesSection } from './RulesSection.tsx';
import type {
  StoredWorkItemRule,
  WorkItemRuleField,
} from './work-item-rules-api.ts';
import {
  customWorkItemRules,
  recordingWorkItemSave,
  workItemRulesLoaderOf,
  workItemRulesView,
} from './work-item-rules-fixtures.ts';
import {
  NO_WORK_ITEM_RULE,
  WORK_ITEM_RULES_KIND,
} from './work-item-rules-rows.ts';

const meta = {
  component: RulesSection<StoredWorkItemRule, WorkItemRuleField>,
  args: {
    heading: 'Rules',
    kind: WORK_ITEM_RULES_KIND,
    columns: [
      { field: 'from', label: 'From', options: WORK_ITEM_SOURCES },
      { field: 'pattern', label: 'Pattern', pattern: true },
    ],
    noRule: NO_WORK_ITEM_RULE,
    project: storyProject,
    loadRules: workItemRulesLoaderOf(workItemRulesView(customWorkItemRules)),
    saveRules: recordingWorkItemSave().save,
  },
  decorators: [rulesFrame],
} satisfies Meta<typeof RulesSection<StoredWorkItemRule, WorkItemRuleField>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Rules' })).toBeVisible();
    await canvas.findByRole('table');
    await expect(
      canvas.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toEqual(['From', 'Pattern', 'Actions']);
  },
};

export const ProjectGone: Story = {
  args: {
    loadRules: workItemRulesLoaderOf({ status: 'missing', refreshSeconds: 60 }),
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        'atlas is no longer in FactoryDeck.',
      ),
    ).toBeVisible();
  },
};
