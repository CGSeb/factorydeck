import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  closedToken,
  fleetToken,
  limitedToken,
} from './runner-tokens-fixtures.ts';
import { TokensTable } from './RunnerTokensTable.tsx';
import { RUNNERS_NOW } from './runners-fixtures.ts';

const meta = {
  component: TokensTable,
  args: {
    tokens: [fleetToken, limitedToken, closedToken],
    now: RUNNERS_NOW,
    onRevoke: fn(),
    onEdit: fn(),
  },
} satisfies Meta<typeof TokensTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ProjectsOfEachToken: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const cells = [...canvasElement.querySelectorAll('tbody tr')].map(
      (row) => row.querySelectorAll('td')[0]?.textContent,
    );
    await expect(cells).toEqual(['All projects', 'alpha, Beta', 'None']);
    await expect(
      canvas.getAllByRole('button').map((button) => button.textContent),
    ).toEqual([
      'Edit projects',
      'Revoke',
      'Edit projects',
      'Revoke',
      'Edit projects',
      'Revoke',
    ]);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Edit projects of limited' }),
    );
    await expect(args.onEdit).toHaveBeenCalledWith(
      limitedToken,
      1,
      expect.any(HTMLElement),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Revoke closed' }),
    );
    await expect(args.onRevoke).toHaveBeenCalledWith(closedToken);
  },
};
