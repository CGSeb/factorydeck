import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SETTINGS_TABS, type SettingsTab } from './project-settings-tabs.ts';
import {
  ProjectSettingsTabs,
  type ProjectSettingsTabsProps,
} from './ProjectSettingsTabs.tsx';

const idOf = (tab: SettingsTab): string => `settings-tab-${tab}`;
const panelIdOf = (tab: SettingsTab): string => `settings-panel-${tab}`;

function TabsWithPanels(props: ProjectSettingsTabsProps): ReactElement {
  const [selected, setSelected] = useState(props.selected);
  return (
    <>
      <ProjectSettingsTabs
        {...props}
        selected={selected}
        onSelect={(tab) => {
          setSelected(tab);
          props.onSelect(tab);
        }}
      />
      {props.panelIdOf !== undefined &&
        SETTINGS_TABS.map((tab) => (
          <div
            key={tab.key}
            role="tabpanel"
            id={panelIdOf(tab.key)}
            aria-labelledby={idOf(tab.key)}
            hidden={tab.key !== selected}
          >
            Cards of {tab.label}
          </div>
        ))}
    </>
  );
}

const meta = {
  component: ProjectSettingsTabs,
  args: { selected: 'general', idOf, panelIdOf, onSelect: fn() },
  render: (args) => <TabsWithPanels {...args} />,
} satisfies Meta<typeof ProjectSettingsTabs>;

export default meta;

type Story = StoryObj<typeof meta>;

function selectedName(canvasElement: HTMLElement): string | null {
  return within(canvasElement)
    .getByRole('tab', { selected: true })
    .getAttribute('aria-label');
}

function shownPanel(canvasElement: HTMLElement): string {
  return within(canvasElement).getByRole('tabpanel').textContent;
}

function selectedStory(tab: SettingsTab, label: string): Story {
  return {
    args: { selected: tab },
    play: async ({ canvasElement }) => {
      await expect(selectedName(canvasElement)).toBe(label);
      await expect(shownPanel(canvasElement)).toBe(`Cards of ${label}`);
    },
  };
}

const KEY_STEPS: readonly (readonly [string, string])[] = [
  ['{ArrowRight}', 'Rules'],
  ['{ArrowDown}', 'Integrations'],
  ['{End}', 'Notifications'],
  ['{ArrowRight}', 'General'],
  ['{ArrowLeft}', 'Notifications'],
  ['{ArrowUp}', 'Automation'],
  ['{Home}', 'General'],
];

async function pressAndCheck(
  canvasElement: HTMLElement,
  key: string,
  label: string,
): Promise<void> {
  await userEvent.keyboard(key);
  await expect(selectedName(canvasElement)).toBe(label);
  await expect(shownPanel(canvasElement)).toBe(`Cards of ${label}`);
  await expect(
    within(canvasElement).getByRole('tab', { name: label }),
  ).toHaveFocus();
}

export const General: Story = {
  args: { selected: 'general' },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('tablist', { name: 'Project settings' }),
    ).toBeVisible();
    await expect(
      canvas.getAllByRole('tab').map((tab) => tab.getAttribute('aria-label')),
    ).toEqual([
      'General',
      'Rules',
      'Integrations',
      'Automation',
      'Notifications',
    ]);
    const general = canvas.getByRole('tab', { name: 'General' });
    await expect(general).toHaveAttribute('tabindex', '0');
    await expect(canvas.getByRole('tab', { name: 'Rules' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    general.focus();
    for (const [key, label] of KEY_STEPS) {
      await pressAndCheck(canvasElement, key, label);
    }
    await expect(args.onSelect).toHaveBeenLastCalledWith('general');
    const calls = args.onSelect.mock.calls.length;
    await userEvent.click(canvas.getByRole('tab', { name: 'General' }));
    await expect(args.onSelect).toHaveBeenCalledTimes(calls);
  },
};

export const Rules: Story = selectedStory('rules', 'Rules');

export const Integrations: Story = selectedStory(
  'integrations',
  'Integrations',
);

export const Automation: Story = selectedStory('automation', 'Automation');

export const Notifications: Story = selectedStory(
  'notifications',
  'Notifications',
);

export const UnsavedDot: Story = {
  args: { selected: 'general', unsaved: { rules: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rules = canvas.getByRole('tab', { name: 'Rules, unsaved changes' });
    await expect(rules.querySelector('.fd-settings-tab-dot')).toHaveAttribute(
      'data-shown',
      'true',
    );
    await expect(
      canvas
        .getByRole('tab', { name: 'General' })
        .querySelector('.fd-settings-tab-dot'),
    ).toHaveAttribute('data-shown', 'false');
  },
};

export const NoTokenBadge: Story = {
  args: { selected: 'integrations', noToken: true },
  play: async ({ canvasElement }) => {
    const tab = within(canvasElement).getByRole('tab', {
      name: 'Integrations, no git host token',
    });
    const badge = tab.querySelector('.fd-settings-tab-badge');
    await expect(badge).toHaveTextContent('1');
    await expect(badge).toHaveAttribute('data-shown', 'true');
  },
};

export const DotAndBadge: Story = {
  args: {
    selected: 'general',
    unsaved: { integrations: true },
    noToken: true,
  },
  play: async ({ canvasElement }) => {
    const tab = within(canvasElement).getByRole('tab', {
      name: 'Integrations, unsaved changes, no git host token',
    });
    const signs = [...tab.querySelectorAll('[data-shown="true"]')].map(
      (sign) => sign.className,
    );
    await expect(signs).toEqual([
      'fd-settings-tab-dot',
      'fd-settings-tab-badge',
    ]);
  },
};

export const Loading: Story = {
  args: { selected: 'integrations' },
  render: (args) => <TabsWithPanels {...args} panelIdOf={undefined} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(selectedName(canvasElement)).toBe('Integrations');
    for (const tab of canvas.getAllByRole('tab')) {
      await expect(tab).not.toHaveAttribute('aria-controls');
    }
    await expect(
      canvasElement.querySelectorAll('[role="tab"] [data-shown="true"]'),
    ).toHaveLength(0);
    await expect(canvas.queryByRole('tabpanel')).toBeNull();
  },
};

export const PhoneWidth: Story = {
  args: { selected: 'notifications' },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(selectedName(canvasElement)).toBe('Notifications');
    await expect(
      canvasElement
        .querySelector<HTMLElement>('.fd-switch-track')
        ?.style.getPropertyValue('--fd-switch-index'),
    ).toBe('4');
  },
};
