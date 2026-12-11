import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import { monthCounts, noCounts } from './stats-fixtures.ts';
import { StatsMergesBar } from './StatsMergesBar.tsx';

const meta = {
  component: StatsMergesBar,
  decorators: [
    (Story) => (
      <>
        <p>Above the chart</p>
        <Story />
      </>
    ),
    surfaceFrame,
  ],
  args: { counts: monthCounts },
} satisfies Meta<typeof StatsMergesBar>;

export default meta;

type Story = StoryObj<typeof meta>;

function segments(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('[data-way]')].map(
    (segment) => segment.textContent,
  );
}

export const ThreeWays: Story = {
  name: 'Three ways',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('How the 24 merges happened')).toBeVisible();
    await expect(
      canvas.getByRole('img', {
        name: '18 merged without a person, 4 merged after a person, 2 merged by a person',
      }),
    ).toBeVisible();
    await expect(segments(canvasElement)).toEqual([
      '18Without a person',
      '4After a person',
      '2By a person',
    ]);
  },
};

export const ThreeWaysDark: Story = {
  ...ThreeWays,
  name: 'Three ways, dark',
  globals: { theme: 'dark' },
};

export const ZeroWay: Story = {
  name: 'A way with no merge',
  args: {
    counts: {
      ...monthCounts,
      merged: 1,
      mergedWithoutPerson: 0,
      mergedAfterPerson: 1,
      mergedByPerson: 0,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('How the 1 merge happened')).toBeVisible();
    await expect(
      canvas.getByRole('img', {
        name: '0 merged without a person, 1 merged after a person, 0 merged by a person',
      }),
    ).toBeVisible();
    await expect(segments(canvasElement)).toEqual(['1After a person']);
  },
};

export const NoMerge: Story = {
  name: 'Hidden with no merge',
  args: { counts: noCounts },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('img')).toBeNull();
    await expect(
      within(canvasElement).queryByText(/merges? happened/),
    ).toBeNull();
  },
};

export const Loading: Story = {
  name: 'Loading',
  args: { counts: undefined },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-pending]')).not.toBeNull();
    await expect(within(canvasElement).queryByRole('img')).toBeNull();
  },
};
