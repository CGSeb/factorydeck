import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  RUNNERS_NOW,
  agentlessRunner,
  restartedRunner,
  tokenRunner,
} from './runners-fixtures.ts';
import { RunnersTable } from './RunnersTable.tsx';

const meta = {
  component: RunnersTable,
  args: {
    runners: [restartedRunner, agentlessRunner],
    now: RUNNERS_NOW,
    manager: true,
    onRemove: fn(),
  },
} satisfies Meta<typeof RunnersTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ForAManager: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 / 1')).toBeVisible();
    await userEvent.click(
      canvas.getByRole('button', { name: 'Remove spare-vm' }),
    );
    await expect(args.onRemove).toHaveBeenCalledWith(agentlessRunner);
    await expect(
      canvas.queryByRole('button', { name: 'Remove ci-vm' }),
    ).toBeNull();
  },
};

export const ForADev: Story = {
  args: { manager: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('columnheader')).toHaveLength(7);
    await expect(canvas.queryByRole('button')).toBeNull();
  },
};

export const RunnerOfAToken: Story = {
  name: 'Runner of a runner token',
  args: { runners: [tokenRunner, restartedRunner], manager: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [tokenRow, connectionRow] = canvas.getAllByRole('row').slice(1);
    await expect(
      within(tokenRow ?? canvasElement).getByText('build-fleet (token)'),
    ).toBeVisible();
    await expect(
      within(connectionRow ?? canvasElement).getByText('Grace'),
    ).toBeVisible();
  },
};
