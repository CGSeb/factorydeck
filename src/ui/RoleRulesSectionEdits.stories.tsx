import { createElement } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { LoadRoleRules } from './role-rules-api.ts';
import {
  customRules,
  pendingRulesSave,
  rulesLoaderOf,
  rulesView,
} from './role-rules-fixtures.ts';
import { LEAVE_QUESTION, SAVE_RULES } from './role-rules-rows.ts';
import {
  loadedRules,
  rowAt,
  ruleNames,
  RulesWithPrompt,
  rulesFrame,
  renameFirst,
  storyProject,
} from './role-rules-story.ts';
import { RoleRulesSection } from './RoleRulesSection.tsx';
import {
  builtInButton,
  builtInTable,
  openBuiltIn,
} from './built-in-rules-story.ts';
import { BUILT_IN_RULES } from './BuiltInRules.tsx';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';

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

export const AddRule: Story = {
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Add rule' }));
    const added = within(rowAt(canvasElement, customRules.length));
    await expect(added.getByLabelText(/^Name of rule \d+$/)).toHaveValue('');
    await waitFor(() =>
      expect(added.getByLabelText(/^Name of rule \d+$/)).toHaveFocus(),
    );
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};

export const MoveAndDelete: Story = {
  args: { loadRoleRules: rulesLoaderOf(rulesView(customRules)) },
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(
      within(rowAt(canvasElement, 0)).getByRole('button', {
        name: /^Move rule \d+ down$/,
      }),
    );
    await expect(ruleNames(canvasElement)).toEqual([
      'auditor',
      'implementer',
      'explorer',
    ]);
    const moved = within(rowAt(canvasElement, 1));
    await waitFor(() =>
      expect(
        moved.getByRole('button', { name: /^Move rule \d+ down$/ }),
      ).toHaveFocus(),
    );
    await userEvent.click(
      moved.getByRole('button', { name: /^Move rule \d+ down$/ }),
    );
    await expect(ruleNames(canvasElement)).toEqual([
      'auditor',
      'explorer',
      'implementer',
    ]);
    await waitFor(() =>
      expect(
        within(rowAt(canvasElement, 2)).getByRole('button', {
          name: /^Move rule \d+ up$/,
        }),
      ).toHaveFocus(),
    );
    await userEvent.click(
      within(rowAt(canvasElement, 1)).getByRole('button', {
        name: /^Delete rule \d+$/,
      }),
    );
    await expect(ruleNames(canvasElement)).toEqual(['auditor', 'implementer']);
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
  },
};

export const UndoneEditKeepsSaveDisabled: Story = {
  play: async ({ canvasElement }) => {
    await renameFirst(canvasElement, 'maker');
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeEnabled();
    const field = within(rowAt(canvasElement, 0)).getByLabelText(
      /^Name of rule \d+$/,
    );
    await userEvent.clear(field);
    await userEvent.type(field, 'implementer');
    await expect(
      canvas.getByRole('button', { name: SAVE_RULES }),
    ).toBeDisabled();
  },
};

export const UnsavedChanges: Story = {
  play: async ({ canvasElement }) => {
    await renameFirst(canvasElement, 'maker');
    const canvas = within(canvasElement);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    await expect(unload.defaultPrevented).toBe(true);
    await userEvent.click(canvas.getByRole('link', { name: 'Stats' }));
    const dialog = await canvas.findByRole('dialog', { name: LEAVE_QUESTION });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(
      within(rowAt(canvasElement, 0)).getByLabelText(/^Name of rule \d+$/),
    ).toHaveValue('maker');
    await userEvent.click(canvas.getByRole('link', { name: 'Stats' }));
    await userEvent.click(
      within(
        await canvas.findByRole('dialog', { name: LEAVE_QUESTION }),
      ).getByRole('button', { name: 'Leave' }),
    );
    await expect(await canvas.findByText('Stats page')).toBeVisible();
  },
};

export const NoChangesLeaveFreely: Story = {
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    await expect(unload.defaultPrevented).toBe(false);
    await userEvent.click(canvas.getByRole('link', { name: 'Stats' }));
    await expect(await canvas.findByText('Stats page')).toBeVisible();
  },
};

const refreshed = storyGate();

function changingRules(): LoadRoleRules {
  return heldAfterFirst(refreshed, (call) =>
    rulesView(
      call === 1
        ? customRules
        : [{ name: 'refreshed', description: 'x', agentType: null }],
      0.05,
    ),
  );
}

export const RefreshKeepsUnsavedChanges: Story = {
  args: { loadRoleRules: fn(changingRules()) },
  play: async ({ canvasElement, args }) => {
    await renameFirst(canvasElement, 'maker');
    refreshed.open();
    await afterRefreshes([args.loadRoleRules]);
    await expect(ruleNames(canvasElement)).toEqual([
      'maker',
      'auditor',
      'explorer',
    ]);
  },
};

const outage = storyGate();
const outageState = { recovered: false };

function rulesThroughOutage(): LoadRoleRules {
  return heldAfterFirst(outage, (call) =>
    call > 1 && !outageState.recovered
      ? { status: 'unreachable', refreshSeconds: 0.05 }
      : rulesView(customRules, 0.05),
  );
}

export const OpenThroughRefreshAndOutage: Story = {
  name: 'Built-in rules stay open through a refresh and an outage',
  args: { loadRoleRules: fn(rulesThroughOutage()) },
  play: async ({ canvasElement, args }) => {
    await loadedRules(canvasElement);
    const canvas = within(canvasElement);
    await openBuiltIn(canvasElement);
    outageState.recovered = false;
    outage.open();
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(
      canvas.queryByRole('button', { name: BUILT_IN_RULES }),
    ).toBeNull();
    outageState.recovered = true;
    await afterRefreshes([args.loadRoleRules]);
    await waitFor(() => expect(builtInTable(canvasElement)).toBeVisible());
    await expect(builtInButton(canvasElement)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  },
};

export const RefreshFollowsWithoutChanges: Story = {
  args: { loadRoleRules: changingRules() },
  play: async ({ canvasElement }) => {
    await loadedRules(canvasElement);
    await waitFor(() =>
      expect(ruleNames(canvasElement)).toEqual(['refreshed']),
    );
  },
};
