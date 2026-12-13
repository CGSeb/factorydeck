import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import {
  READY_MANIFEST,
  appLoaderOf,
  appRead,
  forgetterOf,
  forgettingStore,
  pendingForget,
  someApp,
  starterOf,
} from './github-app-fixtures.ts';
import { GithubAppSection } from './GithubAppSection.tsx';
import { FORGET_TEXT, forgetQuestion } from './github-app-view.ts';

const meta = {
  component: GithubAppSection,
  args: {
    loadGithubApp: appLoaderOf(appRead(someApp)),
    startGithubApp: starterOf(READY_MANIFEST),
    forgetGithubApp: forgetterOf({ status: 'removed' }),
    submitManifest: fn(),
    onChanged: fn(),
    onDismissReturn: fn(),
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/projects']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof GithubAppSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function openForget(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Forget app' }),
  );
  return canvas.findByRole('dialog', { name: forgetQuestion(someApp.name) });
}

async function confirm(dialog: HTMLElement): Promise<void> {
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Forget app' }),
  );
}

export const Asking: Story = {
  name: 'Forget dialog: its question, Cancel focused, Escape closes',
  play: async ({ canvasElement, args }) => {
    const dialog = await openForget(canvasElement);
    await expect(within(dialog).getByText(FORGET_TEXT)).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await expect(
      within(dialog).getByRole('button', { name: 'Forget app' }),
    ).toHaveAttribute('data-danger', 'true');
    await userEvent.keyboard('{Escape}');
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(args.onChanged).not.toHaveBeenCalled();
  },
};

export const Forgetting: Story = {
  name: 'Forget dialog: running, sent once even when opened again',
  args: { forgetGithubApp: fn(pendingForget()) },
  play: async ({ canvasElement, args }) => {
    const dialog = await openForget(canvasElement);
    await confirm(dialog);
    await expect(
      await within(dialog).findByRole('button', { name: 'Forgetting…' }),
    ).toBeDisabled();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    const again = await openForget(canvasElement);
    await expect(
      within(again).getByRole('button', { name: 'Forgetting…' }),
    ).toBeDisabled();
    await expect(args.forgetGithubApp).toHaveBeenCalledTimes(1);
  },
};

export const FailedDatabase: Story = {
  name: 'Forget dialog: a 503 shows in the dialog',
  args: {
    forgetGithubApp: forgetterOf({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    const dialog = await openForget(canvasElement);
    await confirm(dialog);
    await expect(
      await within(dialog).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: 'Forget app' }),
    ).toBeEnabled();
  },
};

export const FailedServer: Story = {
  name: 'Forget dialog: any other failure reads Could not reach the server',
  args: {
    forgetGithubApp: forgetterOf({
      status: 'failed',
      message: SERVER_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    const dialog = await openForget(canvasElement);
    await confirm(dialog);
    await expect(
      await within(dialog).findByText(SERVER_UNREACHABLE),
    ).toBeVisible();
  },
};

const forgetting = forgettingStore();

export const Forgotten: Story = {
  name: 'Forget: the dialog closes, no app, focus on Organization',
  beforeEach: () => {
    forgetting.reset();
  },
  args: {
    loadGithubApp: forgetting.loadGithubApp,
    forgetGithubApp: fn(forgetting.forgetGithubApp),
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await openForget(canvasElement);
    await confirm(dialog);
    const field = await within(canvasElement).findByLabelText('Organization');
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await waitFor(async () => {
      await expect(field).toHaveFocus();
    });
    await expect(args.onChanged).toHaveBeenCalledTimes(1);
    await expect(args.onDismissReturn).toHaveBeenCalled();
    await expect(args.forgetGithubApp).toHaveBeenCalledTimes(1);
    await expect(
      within(canvasElement).queryByRole('link', { name: /Install on GitHub/ }),
    ).toBeNull();
  },
};
