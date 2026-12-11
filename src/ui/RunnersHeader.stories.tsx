import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, within } from 'storybook/test';
import {
  RUNNERS_NOW,
  runnersResponse,
  someRunners,
} from './runners-fixtures.ts';
import { RunnersCards, RunnersHeading } from './RunnersHeader.tsx';

const loaded = runnersResponse(someRunners);

const meta = {
  component: RunnersHeading,
  args: { view: loaded, children: undefined },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  render: (args) => (
    <RunnersHeading {...args}>
      <RunnersCards
        view={args.view}
        now={RUNNERS_NOW}
        manager
        leaving={new Set()}
        onRemove={fn()}
        onEditProjects={undefined}
      />
    </RunnersHeading>
  ),
} satisfies Meta<typeof RunnersHeading>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithRunners: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 online · 5 runners')).toBeVisible();
    await expect(canvas.getByText('Slots in use · 4 of 11')).toBeVisible();
    await expect(canvas.getAllByRole('article')).toHaveLength(5);
  },
};

export const Loading: Story = {
  args: { view: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status', { name: 'Loading' })).toBeVisible();
    await expect(canvas.queryByText(/^Slots in use/)).toBeNull();
    await expect(
      canvasElement.querySelectorAll('.fd-runner-card'),
    ).toHaveLength(3);
  },
};

export const NoCapacity: Story = {
  args: { view: runnersResponse([]) },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-runner-capacity')).toBeNull();
  },
};
