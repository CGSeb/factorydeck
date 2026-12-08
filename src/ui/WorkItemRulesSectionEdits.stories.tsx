import { createElement } from 'react';
import { defaultWorkItemRules as defaultsOfTeam } from '../roles/default-work-items.ts';
import { chooseOption } from './components/select-test.ts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { rulesFrame, storyProject } from './role-rules-story.ts';
import { LEAVE_QUESTION, SAVE_RULES } from './rules-rows.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import type { LoadWorkItemRules } from './work-item-rules-api.ts';
import {
  customWorkItemRules,
  defaultWorkItemRules,
  recordingWorkItemSave,
  retypeFirstPattern,
  workItemCells,
  workItemRowAt,
  workItemRulesLoaderOf,
  workItemRulesView,
  WorkItemRulesWithPrompt,
} from './work-item-rules-fixtures.ts';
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

const sources = (canvasElement: HTMLElement): string[] =>
  workItemCells(canvasElement).map(([from]) => from);

export const AddRule: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await userEvent.click(canvas.getByRole('button', { name: 'Add rule' }));
    await expect(workItemCells(canvasElement).at(-1)).toEqual([
      'description',
      '',
    ]);
    const added = within(workItemRowAt(canvasElement, 3));
    await waitFor(() =>
      expect(
        added.getByRole('combobox', { name: 'From of rule 4' }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};

export const MoveAndDelete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await userEvent.click(
      within(workItemRowAt(canvasElement, 0)).getByRole('button', {
        name: /^Move rule \d+ down$/,
      }),
    );
    await expect(sources(canvasElement)).toEqual([
      'title',
      'branch',
      'description',
    ]);
    await waitFor(() =>
      expect(
        within(workItemRowAt(canvasElement, 1)).getByRole('button', {
          name: /^Move rule \d+ down$/,
        }),
      ).toHaveFocus(),
    );
    await userEvent.click(
      within(workItemRowAt(canvasElement, 0)).getByRole('button', {
        name: /^Delete rule \d+$/,
      }),
    );
    await expect(sources(canvasElement)).toEqual(['branch', 'description']);
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};

const resetting = recordingWorkItemSave();

export const ResetToDefaults: Story = {
  args: { saveWorkItemRules: resetting.save },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset to defaults' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(workItemCells(canvasElement)).toEqual(
      defaultWorkItemRules.map((rule) => [rule.from, rule.pattern]),
    );
    await expect(resetting.sent).toEqual([]);
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};

const linearDefaults = defaultsOfTeam('ENG');
const resettingLinear = recordingWorkItemSave();

export const ResetToLinearDefaults: Story = {
  args: {
    loadWorkItemRules: workItemRulesLoaderOf({
      status: 'ok',
      refreshSeconds: 3600,
      rules: customWorkItemRules,
      defaults: linearDefaults,
    }),
    saveWorkItemRules: resettingLinear.save,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset to defaults' }),
    );
    await expect(workItemCells(canvasElement)).toEqual(
      linearDefaults.map((rule) => [rule.from, rule.pattern]),
    );
    await expect(resettingLinear.sent).toEqual([]);
  },
};

export const UndoneEditKeepsSaveDisabled: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table');
    const from = within(workItemRowAt(canvasElement, 0)).getByRole('combobox', {
      name: /^From of rule \d+$/,
    });
    await chooseOption(from, 'title');
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
    await chooseOption(from, 'branch');
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
  },
};

export const UnsavedChanges: Story = {
  play: async ({ canvasElement }) => {
    await retypeFirstPattern(canvasElement, 'issue (\\d+)');
    const canvas = within(canvasElement);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    await expect(unload.defaultPrevented).toBe(true);
    await userEvent.click(canvas.getByRole('link', { name: 'Stats' }));
    const dialog = await canvas.findByRole('dialog', { name: LEAVE_QUESTION });
    await expect(dialog).toHaveAccessibleDescription(
      'Your changes to the work item rules are lost.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(workItemCells(canvasElement)[0]?.[1]).toBe('issue (\\d+)');
    await userEvent.click(canvas.getByRole('link', { name: 'Stats' }));
    await userEvent.click(
      within(
        await canvas.findByRole('dialog', { name: LEAVE_QUESTION }),
      ).getByRole('button', { name: 'Leave' }),
    );
    await expect(await canvas.findByText('Stats page')).toBeVisible();
  },
};

const refreshed = storyGate();

function changingRules(): LoadWorkItemRules {
  return heldAfterFirst(refreshed, (call) =>
    workItemRulesView(
      call === 1
        ? customWorkItemRules
        : [{ from: 'marker' as const, pattern: '^Item #(\\d+)$' }],
      0.05,
    ),
  );
}

export const RefreshKeepsUnsavedChanges: Story = {
  args: { loadWorkItemRules: fn(changingRules()) },
  play: async ({ canvasElement, args }) => {
    await retypeFirstPattern(canvasElement, 'issue (\\d+)');
    refreshed.open();
    await afterRefreshes([args.loadWorkItemRules]);
    await expect(workItemCells(canvasElement)).toEqual([
      ['branch', 'issue (\\d+)'],
      ['title', '#(\\d+)'],
      ['description', 'issue (\\d+)'],
    ]);
  },
};

export const RefreshFollowsWithoutChanges: Story = {
  args: { loadWorkItemRules: changingRules() },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('table');
    await waitFor(() =>
      expect(workItemCells(canvasElement)).toEqual([
        ['marker', '^Item #(\\d+)$'],
      ]),
    );
  },
};
