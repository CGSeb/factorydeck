import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { boardFeatures } from './feature-board-fixtures.ts';
import { featuresLoaderOf } from './feature-fixtures.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { ready, routed } from './features-story.ts';

const meta = {
  title: 'FeaturesPage/Legend',
  component: FeaturesPage,
  args: { loadFeatures: featuresLoaderOf(boardFeatures) },
  decorators: [routed('/features?period=all')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SplitByRoleLegend: Story = {
  name: 'Split by role legend',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    const legend = canvas.getByRole('list', { name: 'Split by role' });
    await expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['builder', 'reviewer', 'Orchestration']);
    await expect(
      canvasElement.querySelector('.fd-page-header'),
    ).not.toContainElement(legend);
    const veil = canvasElement.querySelector('.fd-reload-veil');
    await expect(veil).not.toContainElement(legend);
    await expect(veil).toContainElement(canvas.getByRole('table'));
  },
};

export const NoRoleNoLegend: Story = {
  name: 'No legend when no issue has a role',
  args: {
    loadFeatures: featuresLoaderOf(
      boardFeatures.map((row) => ({ ...row, roles: [] })),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await ready(canvasElement);
    await expect(canvasElement.querySelector('.fd-role-legend')).toBeNull();
    await expect(
      canvas.queryByRole('list', { name: 'Split by role' }),
    ).toBeNull();
  },
};
