import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  RUNNERS_NOW,
  agentlessRunner,
  closedRunner,
  inheritingRunner,
  limitedRunner,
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
    await expect(canvas.getAllByRole('columnheader')).toHaveLength(8);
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

function projectsCells(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('tbody tr')].map(
    (row) => row.querySelectorAll('td')[4]?.textContent ?? null,
  );
}

export const ProjectsColumn: Story = {
  name: 'Projects of each runner',
  args: {
    runners: [restartedRunner, limitedRunner, inheritingRunner, closedRunner],
    manager: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toContain('Projects');
    await expect(projectsCells(canvasElement)).toEqual([
      'All projects',
      'alpha, gammaOwn choice',
      'Beta',
      'NoneOwn choice',
    ]);
  },
};

export const EditProjects: Story = {
  name: 'Edit projects of a runner',
  args: {
    runners: [limitedRunner, closedRunner],
    manager: true,
    onEditProjects: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const buttons = canvas.getAllByRole('button');
    await expect(buttons.map((button) => button.textContent)).toEqual([
      'Edit projects',
      'Edit projects',
      'Remove',
    ]);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit projects of closed-vm' }),
    );
    await expect(args.onEditProjects).toHaveBeenCalledWith(
      closedRunner,
      1,
      expect.any(HTMLElement),
    );
  },
};
