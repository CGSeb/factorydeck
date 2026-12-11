import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { TrackerKindSwitch } from './TrackerKindSwitch.tsx';
import { KIND } from './trackers-view.ts';

const meta = {
  component: TrackerKindSwitch,
  args: {
    kind: 'linear',
    disabled: false,
    first: { current: null },
    onChange: fn(),
  },
} satisfies Meta<typeof TrackerKindSwitch>;

export default meta;

type Story = StoryObj<typeof meta>;

function options(canvasElement: HTMLElement): HTMLElement[] {
  return within(
    within(canvasElement).getByRole('group', { name: KIND }),
  ).getAllByRole('button');
}

export const Linear: Story = {
  play: async ({ canvasElement, args }) => {
    const [linear, jira] = options(canvasElement);
    await expect(linear).toHaveAttribute('aria-pressed', 'true');
    await expect(jira).toHaveAttribute('aria-pressed', 'false');
    await expect(args.first.current).toBe(linear);
    if (jira === undefined) throw new Error('No Jira option');
    await userEvent.click(jira);
    await expect(args.onChange).toHaveBeenCalledWith('jira');
    await expect(jira).toHaveFocus();
  },
};

export const Jira: Story = {
  args: { kind: 'jira' },
  play: async ({ canvasElement, args }) => {
    const [linear, jira] = options(canvasElement);
    await expect(jira).toHaveAttribute('aria-pressed', 'true');
    await expect(linear).toHaveAttribute('aria-pressed', 'false');
    if (jira === undefined) throw new Error('No Jira option');
    await userEvent.click(jira);
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

export const Checking: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    for (const option of options(canvasElement)) {
      await expect(option).toBeDisabled();
    }
  },
};
