import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { surfaceFrame } from './components/story-frame.ts';
import { MilestoneFilter } from './MilestoneFilter.tsx';

const meta = {
  component: MilestoneFilter,
  decorators: [surfaceFrame],
  args: {
    milestones: [
      { title: '2.1', state: 'open', dueOn: '2026-02-15', issues: 4 },
      { title: '3.0', state: 'open', dueOn: null, issues: 0 },
      { title: 'none', state: 'open', dueOn: null, issues: 1 },
      { title: '2.0', state: 'closed', dueOn: '2026-01-05', issues: 4 },
    ],
    value: null,
    onChange: fn(),
  },
} satisfies Meta<typeof MilestoneFilter>;

export default meta;

type Story = StoryObj<typeof meta>;

function combobox(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('combobox', { name: 'Milestone' });
}

export const Closed: Story = {
  play: async ({ canvasElement, args }) => {
    const select = combobox(canvasElement);
    await expect(within(canvasElement).getByText('Milestone')).toBeVisible();
    await expect(select).toHaveTextContent('All milestones');
    await expect(select).toHaveAttribute('aria-expanded', 'false');
    await chooseOption(select, '2.1 (4)');
    await expect(args.onChange).toHaveBeenCalledWith('2.1');
  },
};

export const Open: Story = {
  play: async ({ canvasElement }) => {
    const select = combobox(canvasElement);
    await expect(await optionTexts(select)).toEqual([
      'All milestones',
      '2.1 (4)',
      '3.0 (0)',
      '2.0 (4) · closed',
      'No milestone',
    ]);
    await userEvent.click(select);
    await expect(select).toHaveAttribute('aria-expanded', 'true');
    const list = within(canvasElement).getByRole('listbox', {
      name: 'Milestone',
    });
    await expect(
      within(list).getByRole('option', { selected: true }),
    ).toHaveTextContent('All milestones');
  },
};

export const MilestoneSelected: Story = {
  args: { value: '2.0' },
  play: async ({ canvasElement, args }) => {
    const select = combobox(canvasElement);
    await expect(select).toHaveTextContent('2.0 (4) · closed');
    await chooseOption(select, 'All milestones');
    await expect(args.onChange).toHaveBeenCalledWith(null);
  },
};

export const NoMilestoneSelected: Story = {
  args: { value: 'none' },
  play: async ({ canvasElement, args }) => {
    const select = combobox(canvasElement);
    await expect(select).toHaveTextContent('No milestone');
    await chooseOption(select, '3.0 (0)');
    await expect(args.onChange).toHaveBeenCalledWith('3.0');
  },
};

export const OnlyInTheUrl: Story = {
  args: { value: '4.0' },
  play: async ({ canvasElement }) => {
    const select = combobox(canvasElement);
    await expect(select).toHaveTextContent('4.0 (0)');
    await expect((await optionTexts(select)).slice(0, 2)).toEqual([
      '4.0 (0)',
      'All milestones',
    ]);
  },
};
