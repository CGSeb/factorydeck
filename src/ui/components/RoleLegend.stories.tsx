import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ORCHESTRATION_COLOR, categoryColor } from '../design/palette.ts';
import { RoleLegend } from './RoleLegend.tsx';
import { surfaceFrame } from './story-frame.ts';

const meta = {
  title: 'Components/RoleLegend',
  component: RoleLegend,
  decorators: [surfaceFrame],
  args: {
    title: 'Split by role',
    roles: [
      { role: 'builder', color: categoryColor(0) },
      { role: 'reviewer', color: categoryColor(1) },
      { role: 'spec writer', color: categoryColor(2) },
      { role: 'Orchestration', color: ORCHESTRATION_COLOR },
    ],
  },
} satisfies Meta<typeof RoleLegend>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithRoles: Story = {
  name: 'With roles',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Split by role')).toBeVisible();
    const list = canvas.getByRole('list', { name: 'Split by role' });
    const items = within(list).getAllByRole('listitem');
    await expect(items.map((item) => item.textContent)).toEqual([
      'builder',
      'reviewer',
      'spec writer',
      'Orchestration',
    ]);
    await expect(items[0]?.querySelector('[aria-hidden="true"]')).toHaveStyle({
      background: categoryColor(0),
    });
    await expect(items[3]?.querySelector('[aria-hidden="true"]')).toHaveStyle({
      background: ORCHESTRATION_COLOR,
    });
  },
};

export const WithoutRoles: Story = {
  name: 'Without roles',
  args: { roles: [] },
  decorators: [
    (Story) => (
      <>
        <p>No issue has a role.</p>
        <Story />
      </>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('Split by role')).not.toBeInTheDocument();
    await expect(canvas.queryByRole('list')).not.toBeInTheDocument();
  },
};
