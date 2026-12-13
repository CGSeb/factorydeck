import type { Meta, StoryObj } from '@storybook/react-vite';
import { createElement } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { WORK_ITEM_SOURCES } from '../roles/default-work-items.ts';
import type { RulesForm } from './rules-form.ts';
import { RuleRowView } from './RuleRowView.tsx';
import type {
  StoredWorkItemRule,
  WorkItemRuleField,
} from './work-item-rules-api.ts';

function stubForm(): RulesForm<StoredWorkItemRule, WorkItemRuleField> {
  return {
    view: undefined,
    rows: undefined,
    changed: false,
    errors: { rows: {} },
    saving: false,
    saved: false,
    focus: undefined,
    change: fn(),
    add: fn(),
    move: fn(),
    remove: fn(),
    builtIn: undefined,
    submit: fn(() => Promise.resolve()),
  };
}

const WorkItemRow = RuleRowView<StoredWorkItemRule, WorkItemRuleField>;

const meta = {
  component: WorkItemRow,
  args: {
    row: { key: 'k0', from: 'branch', pattern: '^feat/(\\d+)' },
    index: 0,
    count: 2,
    columns: [
      { field: 'from', label: 'From', options: WORK_ITEM_SOURCES },
      { field: 'pattern', label: 'Pattern', pattern: true },
    ],
    errors: undefined,
    form: stubForm(),
  },
  render: (args) =>
    createElement(
      'table',
      null,
      createElement('tbody', null, createElement(WorkItemRow, args)),
    ),
} satisfies Meta<typeof WorkItemRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FirstRow: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'From of rule 1' }),
    ).toHaveAttribute('data-value', 'branch');
    await expect(
      canvas.getByRole('textbox', { name: 'Pattern of rule 1' }),
    ).toHaveAttribute('data-pattern', 'true');
    await expect(
      canvas.getByRole('button', { name: 'Move rule 1 up' }),
    ).toBeDisabled();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Move rule 1 down' }),
    );
    await expect(args.form.move).toHaveBeenCalledWith(0, 1);
  },
};

export const WithError: Story = {
  args: {
    index: 1,
    errors: { pattern: 'Pattern is required' },
  },
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByRole('textbox', {
      name: 'Pattern of rule 2',
    });
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription('Pattern is required');
  },
};
