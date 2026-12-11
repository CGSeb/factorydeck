import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { expect, within } from 'storybook/test';
import { PageHeader } from './components/PageHeader.tsx';
import {
  ControlsSkeleton,
  SummarySkeleton,
  TableSkeleton,
} from './FeaturesSkeleton.tsx';

function FirstLoad(): ReactElement {
  return (
    <div className="fd-features">
      <PageHeader
        title="Features"
        summary={<SummarySkeleton />}
        pending
        controls={<ControlsSkeleton />}
      />
      <TableSkeleton />
    </div>
  );
}

const meta = {
  title: 'FeaturesPage/Skeleton',
  component: FirstLoad,
} satisfies Meta<typeof FirstLoad>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FirstLoadShapes: Story = {
  name: 'First load',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Features' }),
    ).toBeVisible();
    await expect(
      canvasElement.querySelectorAll('.fd-features-strip-skeleton > *'),
    ).toHaveLength(5);
    const groups = canvasElement.querySelectorAll(
      '.fd-features-group-skeleton',
    );
    await expect(
      [...groups].map(
        (group) => group.querySelectorAll('.fd-skeleton-row').length,
      ),
    ).toEqual([3, 2, 3]);
    await expect(
      canvas.getAllByRole('status', { name: 'Loading' }),
    ).toHaveLength(2);
  },
};
