import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
  linearFactory,
  linearTracker,
  optionsOf,
} from './project-tracker-fixtures.ts';
import { stateLines } from './project-tracker-view.ts';
import { ConnectionLines, FactoryBlock } from './TrackerSummary.tsx';

const tracker = linearTracker({
  project: { id: 'project-web', name: 'Web app' },
  ownToken: { setAt: '2026-03-12T10:00:00Z', setBy: { id: 1, name: 'Ada' } },
});

const meta = {
  component: ConnectionLines,
  args: { tracker, connection: 'acme · Linear · acme' },
} satisfies Meta<typeof ConnectionLines>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Connection: Story = {
  name: 'Connection lines with an own key',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Web app')).toBeVisible();
    await expect(canvas.getByText(/Own key set on/)).toHaveTextContent(
      'Own key set on 12 Mar 2026 by Ada',
    );
  },
};

const options = optionsOf({ states: [] });

export const Factory: Story = {
  name: 'factory.yml values with missing statuses',
  render: () => (
    <FactoryBlock
      factory={linearFactory}
      lines={stateLines(linearFactory, [])}
      team="ENG"
      options={options}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        'Add these statuses to the Linear team ENG, or change docs/agents/factory.yml.',
      ),
    ).toBeVisible();
  },
};
