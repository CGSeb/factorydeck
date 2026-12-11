import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { useState } from 'react';
import { GroupStrip, type GroupStripProps } from './GroupStrip.tsx';
import { cellOf } from './group-strip-story.ts';
import { reducedMotionFrame } from './story-motion.ts';

function Controlled(props: GroupStripProps<string>) {
  const [value, setValue] = useState<string | null>(props.value);
  return (
    <GroupStrip
      {...props}
      value={value}
      onChange={(group) => {
        props.onChange(group);
        setValue(group);
      }}
    />
  );
}

const meta = {
  component: GroupStrip,
  args: {
    label: 'Stages',
    value: null,
    onChange: fn(),
    items: [
      {
        group: 'ready',
        label: 'Ready',
        marker: { stage: 'ready' },
        count: 2,
        tokens: {
          counts: {
            input: 20_000,
            output: 80_000,
            cacheRead: 900_000,
            cacheWrite: 200_000,
          },
          costUsd: 1.84,
        },
      },
      {
        group: 'working',
        label: 'Working',
        marker: { stage: 'working' },
        count: 2,
        tokens: {
          counts: {
            input: 40_000,
            output: 160_000,
            cacheRead: 2_300_000,
            cacheWrite: 300_000,
          },
          costUsd: 4.12,
        },
      },
      {
        group: 'in-review',
        label: 'In review',
        marker: { stage: 'in-review' },
        count: 3,
        tokens: {
          counts: {
            input: 90_000,
            output: 410_000,
            cacheRead: 6_200_000,
            cacheWrite: 800_000,
          },
          costUsd: 11.3,
        },
      },
      {
        group: 'merged',
        label: 'Merged',
        marker: { stage: 'merged' },
        tone: 'success',
        count: 11,
        tokens: {
          counts: {
            input: 300_000,
            output: 1_700_000,
            cacheRead: 25_100_000,
            cacheWrite: 3_200_000,
          },
          costUsd: 42.75,
          unknownPriceCalls: 1,
        },
      },
    ],
  },
} satisfies Meta<typeof GroupStrip<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

function buttonTexts(canvasElement: HTMLElement): string[] {
  return within(canvasElement)
    .getAllByRole('button')
    .map((button) => button.textContent);
}

export const FourGroupsWithTokens: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(buttonTexts(canvasElement)).toEqual([
      'Ready2',
      'Working2',
      'In review3',
      'Merged11',
    ]);
    await expect(canvas.queryByRole('button', { pressed: true })).toBeNull();
    await expect(canvas.getByText('30.3M')).toBeVisible();
  },
};

export const MergedSelected: Story = {
  args: { value: 'merged' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Merged11');
  },
};

export const WorkingSelected: Story = {
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Working2');
  },
};

export const At360px: Story = {
  name: 'At 360 px',
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
};

export const SelectThenUnselect: Story = {
  render: (args) => <Controlled {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const working = canvas.getByRole('button', { name: 'Working 2' });
    await userEvent.click(working);
    await expect(args.onChange).toHaveBeenLastCalledWith('working');
    await expect(working).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(working);
    await expect(args.onChange).toHaveBeenLastCalledWith(null);
    await expect(canvas.queryByRole('button', { pressed: true })).toBeNull();
  },
};

const JOB_GROUPS: GroupStripProps<string>['items'] = [
  {
    group: 'running',
    label: 'Running',
    marker: { stage: 'working' },
    count: 2,
  },
  {
    group: 'failed',
    label: 'Failed',
    marker: { color: 'var(--fd-danger)' },
    count: 1,
  },
  {
    group: 'finished',
    label: 'Finished',
    marker: { stage: 'merged' },
    tone: 'success',
    count: 9,
  },
];

export const ThreeGroupsWithoutTokens: Story = {
  args: { label: 'States', items: JOB_GROUPS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('group', { name: 'States' })).toBeVisible();
    await expect(buttonTexts(canvasElement)).toEqual([
      'Running2',
      'Failed1',
      'Finished9',
    ]);
    await expect(canvas.queryByText('tokens')).toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-group-strip-tokens'),
    ).toHaveLength(0);
  },
};

export const ThreeGroupsAt360px: Story = {
  name: 'Three groups at 360 px',
  args: { label: 'States', items: JOB_GROUPS, value: 'finished' },
  decorators: [
    (Story) => (
      <div style={{ width: '360px', maxWidth: '100%' }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { pressed: true }),
    ).toHaveTextContent('Finished9');
  },
};

export const WithoutCounts: Story = {
  args: {
    label: 'States',
    items: JOB_GROUPS.map(({ group, label, marker }) => ({
      group,
      label,
      marker,
    })),
  },
  play: async ({ canvasElement }) => {
    await expect(buttonTexts(canvasElement)).toEqual([
      'Running',
      'Failed',
      'Finished',
    ]);
    await expect(
      canvasElement.querySelectorAll('.fd-group-strip-count'),
    ).toHaveLength(3);
  },
};

export const NoSelection: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Stages' }),
    ).toHaveAttribute('data-chosen', 'false');
    await expect(
      cellOf(canvasElement, 'Merged 11').style.getPropertyValue(
        '--fd-strip-color',
      ),
    ).toBe('var(--fd-stage-merged)');
  },
};

export const OneSelectedOthersFaded: Story = {
  args: { value: 'in-review' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Stages' }),
    ).toHaveAttribute('data-chosen', 'true');
    await expect(cellOf(canvasElement, 'In review 3')).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(cellOf(canvasElement, 'Ready 2')).toHaveAttribute(
      'data-selected',
      'false',
    );
  },
};

export const ColourFailingContrast: Story = {
  args: {
    label: 'States',
    value: 'pale',
    items: [
      {
        group: 'pale',
        label: 'Pale',
        marker: { color: 'var(--fd-stage-backlog)' },
        count: 4,
      },
      {
        group: 'deep',
        label: 'Deep',
        marker: { color: 'var(--fd-stage-merged)' },
        count: 2,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const pale = cellOf(canvasElement, 'Pale 4').style;
    for (const theme of ['light', 'dark']) {
      await expect(pale.getPropertyValue(`--fd-strip-ink-${theme}`)).toBe(
        'var(--fd-ink)',
      );
      await expect(
        cellOf(canvasElement, 'Deep 2').style.getPropertyValue(
          `--fd-strip-ink-${theme}`,
        ),
      ).toBe('var(--fd-stage-merged)');
    }
  },
};

export const DarkWithSelection: Story = {
  args: { value: 'working' },
  globals: { theme: 'dark' },
};

export const ReducedMotion: Story = {
  render: (args) => <Controlled {...args} />,
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Ready 2' }),
    );
    await expect(
      within(canvasElement).getByRole('group', { name: 'Stages' }),
    ).toHaveAttribute('data-chosen', 'true');
  },
};
