import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { PageHeader } from './components/PageHeader.tsx';
import {
  FrictionFiltersSkeleton,
  FrictionsBodySkeleton,
  FrictionsSummarySkeleton,
} from './FrictionsSkeleton.tsx';

const meta = {
  component: FrictionsBodySkeleton,
  render: () => (
    <div className="fd-frictions">
      <PageHeader
        title="Frictions"
        summary={<FrictionsSummarySkeleton />}
        pending
        controls={<FrictionFiltersSkeleton />}
      />
      <FrictionsBodySkeleton />
    </div>
  ),
} satisfies Meta<typeof FrictionsBodySkeleton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Body: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(4);
  },
};

export const Filters: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelectorAll('.fd-frictions-pills-skeleton > *'),
    ).toHaveLength(5);
  },
};
