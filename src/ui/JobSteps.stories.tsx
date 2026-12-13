import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { buildStepEvents } from './job-step-fixtures.ts';
import { stepEntries } from './job-steps.ts';
import { JobSteps } from './JobSteps.tsx';

const entries = stepEntries(buildStepEvents);

const meta = {
  component: JobSteps,
  args: {
    entries,
    earlier: false,
    ended: true,
    current: null,
    narrow: false,
    onJump: fn(),
  },
} satisfies Meta<typeof JobSteps>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Steps: Story = {
  play: async ({ canvasElement, args }) => {
    const nav = within(canvasElement).getByRole('navigation', {
      name: 'Steps',
    });
    const rows = within(nav).getAllByRole('button');
    await expect(rows).toHaveLength(8);
    const row = rows[4];
    if (row === undefined) throw new Error('No fifth step');
    await expect(row).toHaveTextContent(/^reviewer · #12 \(2\)\d\d:\d\d$/);
    await userEvent.click(row);
    await expect(args.onJump).toHaveBeenCalledWith(17);
  },
};

export const CurrentStep: Story = {
  args: { current: 23 },
  play: async ({ canvasElement }) => {
    const current = canvasElement.querySelector('[aria-current="step"]');
    await expect(current).toHaveTextContent(/^reviewer · #12 \(3\)/);
  },
};

export const EarlierStepsNotShown: Story = {
  args: { earlier: true, entries: entries.slice(5) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('Earlier steps not shown.'),
    ).toBeVisible();
  },
};

export const NoStepsYet: Story = {
  args: { entries: [], ended: false },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('No steps yet.'),
    ).toBeVisible();
  },
};

export const NoSteps: Story = {
  args: { entries: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('No steps.')).toBeVisible();
  },
};

export const Narrow: Story = {
  args: { narrow: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('combobox', { name: 'Jump to step' }),
    ).toHaveTextContent('Jump to step…');
  },
};
