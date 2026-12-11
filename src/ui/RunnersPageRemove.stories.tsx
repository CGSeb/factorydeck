import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
  pendingRemove,
  quietRunner,
  removableRunners,
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
  someRunners,
} from './runners-fixtures.ts';
import { RunnersPage } from './RunnersPage.tsx';

const meta = {
  component: RunnersPage,
  args: {
    loadRunners: runnersLoaderOf(runnersResponse(someRunners)),
    removeRunner: fn(removeAnswer({ status: 'removed' })),
    manager: true,
    origin: RUNNERS_ORIGIN,
    now: RUNNERS_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/runners']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof RunnersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

const QUESTION = 'Remove old-box?';
const TEXT = 'It comes back if it asks for work again.';

function rowNames(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('.fd-runner-name')].map(
    (cell) => cell.textContent,
  );
}

async function askToRemove(
  canvasElement: HTMLElement,
  name = 'old-box',
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: `Remove ${name}` }),
  );
  return canvas.getByRole('dialog', { name: `Remove ${name}?` });
}

export const RemoveDialog: Story = {
  name: 'Remove dialog',
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRemove(canvasElement);
    await expect(dialog).toHaveTextContent(QUESTION);
    await expect(dialog).toHaveTextContent(TEXT);
    const confirm = within(dialog).getByRole('button', { name: 'Remove' });
    await expect(confirm).toHaveAttribute('data-danger', 'true');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(args.removeRunner).not.toHaveBeenCalled();
    await expect(rowNames(canvasElement)).toHaveLength(5);
  },
};

export const Removing: Story = {
  args: { removeRunner: fn(pendingRemove()) },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRemove(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Removing…' }),
    ).toBeDisabled();
    await expect(args.removeRunner).toHaveBeenCalledWith(2);
    await userEvent.keyboard('{Escape}');
    await expect(within(canvasElement).getByRole('dialog')).toBeVisible();
  },
};

export const Removed: Story = {
  args: { loadRunners: fn(runnersLoaderOf(runnersResponse(someRunners))) },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRemove(canvasElement);
    await expect(args.loadRunners).toHaveBeenCalledTimes(1);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(args.removeRunner).toHaveBeenCalledWith(2);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual([
        'build-box',
        'ci-vm',
        'spare-vm',
        'stuck-vm',
      ]),
    );
    await expect(canvas.getByText('2 online · 4 runners')).toBeVisible();
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Remove spare-vm' }),
      ).toHaveFocus(),
    );
  },
};

export const RemovedLast: Story = {
  name: 'Removed the only runner',
  args: { loadRunners: runnersLoaderOf(runnersResponse([quietRunner])) },
  play: async ({ canvasElement }) => {
    const dialog = await askToRemove(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('region', { name: 'No runner yet.' }),
    ).toBeVisible();
    await expect(canvas.getByText('0 online · 0 runners')).toBeVisible();
    await waitFor(() =>
      expect(canvasElement.querySelector('.fd-runners-page')).toHaveFocus(),
    );
  },
};

export const RemovedLastOfSeveral: Story = {
  name: 'Removed the last of several runners',
  args: { loadRunners: runnersLoaderOf(runnersResponse(removableRunners)) },
  play: async ({ canvasElement }) => {
    const dialog = await askToRemove(canvasElement, 'spare-vm');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(['build-box', 'old-box']),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Remove old-box' }),
      ).toHaveFocus(),
    );
  },
};

export const RemovedBeforeBusyRunner: Story = {
  name: 'Removed a runner before one with no Remove button',
  play: async ({ canvasElement }) => {
    const dialog = await askToRemove(canvasElement, 'spare-vm');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual([
        'build-box',
        'ci-vm',
        'old-box',
        'stuck-vm',
      ]),
    );
    await expect(
      canvas.queryByRole('button', { name: 'Remove stuck-vm' }),
    ).toBeNull();
    await waitFor(() =>
      expect(canvasElement.querySelector('.fd-runners-page')).toHaveFocus(),
    );
  },
};

export const RemoveRefused: Story = {
  name: 'Remove refused with the API message',
  args: {
    removeRunner: fn(
      removeAnswer({ status: 'failed', message: 'old-box is online' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRemove(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'old-box is online',
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Remove' }),
    ).toBeEnabled();
    await expect(rowNames(canvasElement)).toHaveLength(5);
  },
};

export const RemoveError: Story = {
  args: {
    removeRunner: fn(
      removeAnswer({ status: 'failed', message: DATABASE_UNREACHABLE }),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRemove(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      DATABASE_UNREACHABLE,
    );
  },
};
