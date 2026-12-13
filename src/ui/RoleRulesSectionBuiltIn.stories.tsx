import { createElement } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  builtInButton,
  builtInCells,
  builtInHeaders,
  builtInTable,
  openBuiltIn,
} from './built-in-rules-story.ts';
import { BUILT_IN_RULES } from './BuiltInRules.tsx';
import {
  customRules,
  defaultRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { NO_RULE, SAVE_RULES } from './role-rules-rows.ts';
import {
  loadedRules,
  rowAt,
  RulesWithPrompt,
  rulesFrame,
  storyProject,
} from './role-rules-story.ts';
import { RoleRulesSection } from './RoleRulesSection.tsx';
import { ADDED_RULES_INTRO } from './RulesSection.tsx';

const meta = {
  component: RoleRulesSection,
  args: {
    project: storyProject,
    loadRoleRules: rulesLoaderOf(rulesView(customRules)),
    saveRoleRules: pendingRulesSave(),
  },
  decorators: [rulesFrame],
  render: (args) => createElement(RulesWithPrompt, args),
} satisfies Meta<typeof RoleRulesSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closed: Story = {
  name: 'Added rules under the sentence, built-in rules closed',
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.getByText(ADDED_RULES_INTRO)).toBeVisible();
    await expect(builtInButton(canvasElement)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(canvas.getAllByRole('table')).toHaveLength(1);
    const explorer = within(rowAt(canvasElement, 2));
    await expect(
      explorer.getByLabelText(/^Description pattern of rule \d+$/),
    ).toHaveValue('');
    await expect(
      explorer.getByLabelText(/^Agent type pattern of rule \d+$/),
    ).toHaveValue('^Explore$');
  },
};

export const NoAddedRule: Story = {
  args: { loadRoleRules: rulesLoaderOf(rulesView([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_RULE)).toBeVisible();
    await expect(NO_RULE).toBe('No added role rule.');
    await expect(canvas.getByText(ADDED_RULES_INTRO)).toBeVisible();
    await expect(canvas.queryByRole('table')).toBeNull();
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
    await expect(builtInButton(canvasElement)).toBeVisible();
  },
};

export const RoleRulesOpen: Story = {
  name: 'Built-in role rules open',
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    const table = await openBuiltIn(canvasElement);
    await expect(builtInHeaders(table)).toEqual([
      'Name',
      'Description pattern',
      'Agent type pattern',
    ]);
    await expect(builtInCells(table)).toEqual(
      defaultRules.map((rule) => [
        rule.name,
        rule.description ?? '',
        rule.agentType ?? '',
      ]),
    );
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    await expect(unload.defaultPrevented).toBe(false);
    await userEvent.click(builtInButton(canvasElement));
    await expect(builtInButton(canvasElement)).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(builtInTable(canvasElement)).toBeNull();
  },
};

export const ProjectRemoved: Story = {
  args: {
    loadRoleRules: rulesLoaderOf({ status: 'missing', refreshSeconds: 60 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('atlas is no longer in FactoryDeck.'),
    ).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: BUILT_IN_RULES }),
    ).toBeNull();
  },
};
