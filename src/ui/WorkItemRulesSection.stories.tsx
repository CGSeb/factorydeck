import { createElement } from 'react';
import { chooseOption, optionTexts } from './components/select-test.ts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { SAVED, SAVING } from './project-settings-form.ts';
import { rulesFrame, storyProject } from './role-rules-story.ts';
import { SAVE_RULES } from './rules-rows.ts';
import {
  customWorkItemRules,
  defaultWorkItemRules,
  pendingWorkItemRules,
  recordingWorkItemSave,
  retypeFirstPattern,
  workItemCells,
  workItemRowAt,
  workItemRulesLoaderOf,
  workItemRulesSaverOf,
  workItemRulesServer,
  workItemRulesView,
  WorkItemRulesWithPrompt,
} from './work-item-rules-fixtures.ts';
import { NO_WORK_ITEM_RULE } from './work-item-rules-rows.ts';
import {
  builtInButton,
  builtInCells,
  builtInHeaders,
  openBuiltIn,
} from './built-in-rules-story.ts';
import { BUILT_IN_RULES } from './BuiltInRules.tsx';
import { ADDED_RULES_INTRO } from './RulesSection.tsx';
import { WorkItemRulesSection } from './WorkItemRulesSection.tsx';

const meta = {
  component: WorkItemRulesSection,
  args: {
    project: storyProject,
    loadWorkItemRules: workItemRulesLoaderOf(
      workItemRulesView(customWorkItemRules),
    ),
    saveWorkItemRules: recordingWorkItemSave().save,
  },
  decorators: [rulesFrame],
  render: (args) => createElement(WorkItemRulesWithPrompt, args),
} satisfies Meta<typeof WorkItemRulesSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { loadWorkItemRules: pendingWorkItemRules() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { name: 'Work item rules' }),
    ).toBeVisible();
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: BUILT_IN_RULES }),
    ).toBeNull();
  },
};

export const AddedRulesClosed: Story = {
  name: 'Added rules, built-in rules closed',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await expect(canvas.getByText(ADDED_RULES_INTRO)).toBeVisible();
    await expect(workItemCells(canvasElement)).toEqual([
      ['branch', '^[a-z]+/(\\d+)-'],
      ['title', '#(\\d+)'],
      ['description', 'issue (\\d+)'],
    ]);
    await expect(
      canvas.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toEqual(['From', 'Pattern', 'Actions']);
    await expect(builtInButton(canvasElement)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(canvas.getAllByRole('table')).toHaveLength(1);
    const second = within(workItemRowAt(canvasElement, 1));
    const from = second.getByRole('combobox', { name: 'From of rule 2' });
    await expect(await optionTexts(from)).toEqual([
      'description',
      'branch',
      'title',
    ]);
    const pattern = second.getByRole('textbox', { name: 'Pattern of rule 2' });
    await expect(pattern).toHaveAttribute('data-pattern', 'true');
    for (const name of [
      'Move rule 2 up',
      'Move rule 2 down',
      'Delete rule 2',
    ]) {
      await expect(second.getByRole('button', { name })).toBeVisible();
    }
    await expect(
      within(workItemRowAt(canvasElement, 0)).getByRole('button', {
        name: 'Move rule 1 up',
      }),
    ).toBeDisabled();
    await expect(
      within(workItemRowAt(canvasElement, 2)).getByRole('button', {
        name: 'Move rule 3 down',
      }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole('button', { name: 'Add rule' }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: 'Reset to defaults' }),
    ).toBeNull();
  },
};

export const NoAddedRule: Story = {
  args: {
    loadWorkItemRules: workItemRulesLoaderOf(workItemRulesView([])),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_WORK_ITEM_RULE)).toBeVisible();
    await expect(NO_WORK_ITEM_RULE).toBe('No added work item rule.');
    await expect(canvas.getByText(ADDED_RULES_INTRO)).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
    await expect(builtInButton(canvasElement)).toBeVisible();
  },
};

export const WorkItemRulesOpen: Story = {
  name: 'Built-in work item rules open',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    const table = await openBuiltIn(canvasElement);
    await expect(builtInHeaders(table)).toEqual(['From', 'Pattern']);
    await expect(builtInCells(table)).toEqual(
      defaultWorkItemRules.map((rule) => [rule.from, rule.pattern]),
    );
    await expect(within(table).queryAllByRole('combobox')).toEqual([]);
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
  },
};

export const Unreachable: Story = {
  args: {
    loadWorkItemRules: workItemRulesLoaderOf({
      status: 'unreachable',
      refreshSeconds: 60,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: BUILT_IN_RULES }),
    ).toBeNull();
  },
};

const saving = recordingWorkItemSave();

export const Saving: Story = {
  args: { saveWorkItemRules: saving.save },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await chooseOption(
      within(workItemRowAt(canvasElement, 1)).getByRole('combobox', {
        name: /^From of rule \d+$/,
      }),
      'branch',
    );
    await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
    await expect(canvas.getByRole('button', { name: SAVING })).toBeDisabled();
    await expect(saving.sent[0]?.[1]).toEqual({
      from: 'branch',
      pattern: '#(\\d+)',
    });
    await expect(saving.sent[0]).toHaveLength(customWorkItemRules.length);
  },
};

export const Saved: Story = {
  args: workItemRulesServer(customWorkItemRules),
  play: async ({ canvasElement }) => {
    await retypeFirstPattern(canvasElement, '^feat/(\\d+)');
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
    await expect(await canvas.findByText(SAVED)).toBeVisible();
    await waitFor(() =>
      expect(workItemCells(canvasElement)[0]).toEqual([
        'branch',
        '^feat/(\\d+)',
      ]),
    );
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
  },
};

async function refused(
  canvasElement: HTMLElement,
  label: string,
  message: string,
) {
  await retypeFirstPattern(canvasElement, 'issue (\\d+)');
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
  await expect(await canvas.findByText(message)).toBeVisible();
  const field = within(workItemRowAt(canvasElement, 1)).getByLabelText(
    `${label} of rule 2`,
  );
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(message);
  await waitFor(() => expect(field).toHaveFocus());
  await expect(workItemCells(canvasElement)[0]?.[1]).toBe('issue (\\d+)');
}

export const RefusedFrom: Story = {
  args: {
    saveWorkItemRules: workItemRulesSaverOf({
      status: 'invalid',
      field: 'from',
      rule: 1,
      message: 'Use description, branch or title',
    }),
  },
  play: async ({ canvasElement }) => {
    await refused(canvasElement, 'From', 'Use description, branch or title');
  },
};

export const RefusedPattern: Story = {
  args: {
    saveWorkItemRules: workItemRulesSaverOf({
      status: 'invalid',
      field: 'pattern',
      rule: 1,
      message: 'Needs exactly one capture group, found 0',
    }),
  },
  play: async ({ canvasElement }) => {
    await refused(
      canvasElement,
      'Pattern',
      'Needs exactly one capture group, found 0',
    );
  },
};

export const RefusedList: Story = {
  args: {
    saveWorkItemRules: workItemRulesSaverOf({
      status: 'invalid',
      field: 'rules',
      rule: undefined,
      message: 'At most 50 rules',
    }),
  },
  play: async ({ canvasElement }) => {
    await retypeFirstPattern(canvasElement, 'issue (\\d+)');
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
    await expect(await canvas.findByText('At most 50 rules')).toBeVisible();
    for (const input of [
      ...canvas.getAllByRole('textbox'),
      ...canvas.getAllByRole('combobox'),
    ]) {
      await expect(input).toHaveAttribute('aria-invalid', 'false');
    }
  },
};

export const RefusedProjectGone: Story = {
  args: { saveWorkItemRules: workItemRulesSaverOf({ status: 'missing' }) },
  play: async ({ canvasElement }) => {
    await retypeFirstPattern(canvasElement, 'issue (\\d+)');
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
    await expect(
      await canvas.findByText('atlas is no longer in FactoryDeck.'),
    ).toBeVisible();
  },
};

export const RefusedDatabaseDown: Story = {
  args: {
    saveWorkItemRules: workItemRulesSaverOf({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    await retypeFirstPattern(canvasElement, 'issue (\\d+)');
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: SAVE_RULES }));
    await expect(await canvas.findByText(DATABASE_UNREACHABLE)).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};
