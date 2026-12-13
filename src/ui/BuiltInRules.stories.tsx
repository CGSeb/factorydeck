import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { defaultWorkItemRules } from '../roles/default-work-items.ts';
import {
  builtInButton,
  builtInCells,
  builtInHeaders,
  builtInTable,
  openBuiltIn,
} from './built-in-rules-story.ts';
import { BuiltInRules } from './BuiltInRules.tsx';
import { useFoldToggle } from './components/fold-toggle.ts';
import { heldMotionTimer } from './components/motion-timer.ts';
import {
  heldMotionFrame,
  reducedMotionQuery,
} from './components/story-motion.ts';
import { defaultRules } from './role-rules-fixtures.ts';
import { ROLE_RULES_KIND } from './role-rules-rows.ts';
import type { RuleColumn } from './RuleRowView.tsx';
import type { Cells } from './rules-rows.ts';
import { WORK_ITEM_RULES_KIND } from './work-item-rules-rows.ts';

const ROLE_COLUMNS: readonly RuleColumn<string>[] = [
  { field: 'name', label: 'Name' },
  { field: 'description', label: 'Description pattern', pattern: true },
  { field: 'agentType', label: 'Agent type pattern', pattern: true },
];

const WORK_ITEM_COLUMNS: readonly RuleColumn<string>[] = [
  { field: 'from', label: 'From' },
  { field: 'pattern', label: 'Pattern', pattern: true },
];

const roleCells = defaultRules.map((rule) => ROLE_RULES_KIND.cellsOf(rule));

function workItemCells(team: string | null): Cells<string>[] {
  return defaultWorkItemRules(team).map((rule) =>
    WORK_ITEM_RULES_KIND.cellsOf(rule),
  );
}

function Disclosure({
  columns,
  rules,
}: {
  columns: readonly RuleColumn<string>[];
  rules: readonly Cells<string>[];
}): ReactElement {
  const fold = useFoldToggle();
  return <BuiltInRules fold={fold} columns={columns} rules={rules} />;
}

const meta = {
  component: BuiltInRules<string>,
  args: {
    fold: { open: false, phase: 'still', toggle: fn() },
    columns: ROLE_COLUMNS,
    rules: roleCells,
  },
  render: ({ columns, rules }) => (
    <Disclosure columns={columns} rules={rules} />
  ),
} satisfies Meta<typeof BuiltInRules<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

function foldOf(canvasElement: HTMLElement): HTMLElement | null {
  return canvasElement.querySelector<HTMLElement>('.fd-built-in-fold');
}

export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const button = builtInButton(canvasElement);
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toHaveTextContent(/^Built-in rules$/);
    await expect(button.querySelector('.fd-built-in-chevron')).not.toBeNull();
    await expect(foldOf(canvasElement)).toBeNull();
    button.focus();
    await userEvent.keyboard('{Enter}');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard(' ');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  },
};

export const RoleRulesOpen: Story = {
  play: async ({ canvasElement }) => {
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
    await expect(within(table).queryAllByRole('textbox')).toEqual([]);
    await expect(within(table).queryAllByRole('button')).toEqual([]);
    await expect(table.querySelector('caption')).toBeNull();
  },
};

export const WorkItemRulesOpen: Story = {
  args: { columns: WORK_ITEM_COLUMNS, rules: workItemCells(null) },
  play: async ({ canvasElement }) => {
    const table = await openBuiltIn(canvasElement);
    await expect(builtInHeaders(table)).toEqual(['From', 'Pattern']);
    await expect(builtInCells(table)).toEqual(
      defaultWorkItemRules(null).map((rule) => [rule.from, rule.pattern]),
    );
  },
};

export const TeamPatterns: Story = {
  name: 'A Linear or Jira project shows its team pattern',
  args: { columns: WORK_ITEM_COLUMNS, rules: workItemCells('ENG') },
  play: async ({ canvasElement }) => {
    const table = await openBuiltIn(canvasElement);
    const [, description, title] = builtInCells(table);
    await expect(description?.[1]).toContain('ENG-');
    await expect(title?.[1]).toContain('ENG-');
  },
};

export const PatternsAsStored: Story = {
  name: 'Patterns show as stored: trailing spaces kept, long ones wrap',
  args: {
    rules: [
      { name: 'builder', description: '^Build ', agentType: '' },
      {
        name: 'reviewer',
        description: `^(${'Review|'.repeat(30)}Check) `,
        agentType: '',
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const table = await openBuiltIn(canvasElement);
    const [first] = builtInCells(table);
    await expect(first).toEqual(['builder', '^Build ', '']);
    const [, pattern] = within(table).getAllByRole('cell');
    await expect(pattern).toHaveAttribute('data-pattern', 'true');
  },
};

const folding = heldMotionTimer();

export const Motion: Story = {
  name: 'The table unfolds, then folds away',
  decorators: [heldMotionFrame(folding)],
  play: async ({ canvasElement }) => {
    const button = builtInButton(canvasElement);
    await userEvent.click(button);
    await expect(foldOf(canvasElement)).toHaveAttribute('data-fold', 'opening');
    folding.release();
    await waitFor(() =>
      expect(foldOf(canvasElement)).not.toHaveAttribute('data-fold'),
    );
    await userEvent.click(button);
    const closing = foldOf(canvasElement);
    await expect(closing).toHaveAttribute('data-fold', 'closing');
    await expect(closing).toHaveAttribute('aria-hidden', 'true');
    await expect(closing).toHaveAttribute('inert');
    await expect(builtInTable(canvasElement)).toBeNull();
    folding.release();
    await waitFor(() => expect(foldOf(canvasElement)).toBeNull());
  },
};

export const ReducedMotion: Story = {
  name: 'Under reduced motion the table opens and closes at once',
  decorators: [reducedMotionQuery],
  play: async ({ canvasElement }) => {
    const button = builtInButton(canvasElement);
    await userEvent.click(button);
    await expect(foldOf(canvasElement)).not.toHaveAttribute('data-fold');
    await userEvent.click(button);
    await expect(foldOf(canvasElement)).toBeNull();
  },
};
