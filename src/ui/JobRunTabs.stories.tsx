import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { failedRun, run } from './job-fixtures.ts';
import { JobRunTabs } from './JobRunTabs.tsx';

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

export const ManyRunsWrap: Story = {
  args: {
    tabs: Array.from({ length: 14 }, (_, index) => ({
      attempt: index + 1,
      run: run(index + 1),
    })),
    selected: 14,
  },
};
