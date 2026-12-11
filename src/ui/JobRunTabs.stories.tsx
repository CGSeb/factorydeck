import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { failedRun, run } from './job-fixtures.ts';
import { JobRunTabs, type JobRunTabsProps } from './JobRunTabs.tsx';

const tabs = [
  { attempt: 1, run: failedRun },
  { attempt: 2, run: run(22, { attempt: 2 }) },
  { attempt: 3, run: undefined },
];

const meta = {
  component: JobRunTabs,
  args: {
    tabs,
    selected: 2,
    idOf: (attempt: number) => `run-tab-${String(attempt)}`,
    panelId: 'run-panel',
    onSelect: fn(),
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <div id="run-panel" role="tabpanel" aria-labelledby="run-tab-2">
          Output of run 2
        </div>
      </>
    ),
  ],
} satisfies Meta<typeof JobRunTabs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ArrowKeys: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const second = canvas.getByRole('tab', { name: 'Run 2' });
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(second).toHaveAttribute('tabindex', '0');
    second.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(args.onSelect).toHaveBeenLastCalledWith(tabs[2]);
    await expect(canvas.getByRole('tab', { name: 'Run 3' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    await expect(args.onSelect).toHaveBeenLastCalledWith(tabs[0]);
  },
};

export const ManyRunsScroll: Story = {
  args: {
    tabs: Array.from({ length: 14 }, (_, index) => ({
      attempt: index + 1,
      run: run(index + 1),
    })),
    selected: 14,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(thumbIndex(canvasElement)).toBe('13');
    await expect(
      within(canvasElement).getByRole('tab', { selected: true }),
    ).toHaveTextContent('Run 14');
  },
};

function thumbIndex(canvasElement: HTMLElement): string | undefined {
  return canvasElement
    .querySelector<HTMLElement>('.fd-switch-track')
    ?.style.getPropertyValue('--fd-switch-index');
}

export const AtRun1: Story = {
  args: { selected: 1 },
  play: async ({ canvasElement }) => {
    await expect(thumbIndex(canvasElement)).toBe('0');
    await expect(
      within(canvasElement).getByRole('tablist', { name: 'Runs' }),
    ).toBeVisible();
  },
};

export const AtRun3: Story = {
  args: { selected: 3 },
  play: async ({ canvasElement }) => {
    await expect(thumbIndex(canvasElement)).toBe('2');
  },
};

function Controlled(props: JobRunTabsProps): ReactElement {
  const [selected, setSelected] = useState(props.selected);
  return (
    <JobRunTabs
      {...props}
      selected={selected}
      onSelect={(tab) => {
        props.onSelect(tab);
        setSelected(tab.attempt);
      }}
    />
  );
}

export const MovingBeforeOutput: Story = {
  render: (args) => <Controlled {...args} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('tab', { name: 'Run 1' }),
    );
    await expect(thumbIndex(canvasElement)).toBe('0');
  },
};

export const Dark: Story = {
  globals: { theme: 'dark' },
};
