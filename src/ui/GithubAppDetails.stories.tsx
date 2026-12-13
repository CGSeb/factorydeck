import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
  appInstallationsFailed,
  appNotInstalled,
  appWithTwo,
  someApp,
} from './github-app-fixtures.ts';
import { GithubAppDetails } from './GithubAppDetails.tsx';
import { NOT_INSTALLED } from './github-app-view.ts';

const meta = {
  component: GithubAppDetails,
  args: {
    app: someApp,
    forget: {
      removal: undefined,
      open: fn(),
      close: fn(),
      confirm: fn(() => Promise.resolve()),
    },
  },
} satisfies Meta<typeof GithubAppDetails>;

export default meta;

type Story = StoryObj<typeof meta>;

function newTab(name: string): string {
  return `${name} (opens in a new tab)`;
}

export const OneInstallation: Story = {
  name: 'An app installed on one account',
  args: { app: someApp },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = await canvas.findByRole('link', {
      name: newTab(someApp.name),
    });
    await expect(name).toHaveAttribute('href', someApp.htmlUrl);
    await expect(name).toHaveAttribute('target', '_blank');
    await expect(name).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(name.parentElement).toHaveTextContent(
      `${someApp.name} (opens in a new tab) · owned by example-org`,
    );
    const created = canvas.getByText(/^Created on/);
    await expect(created).toHaveTextContent('Created on 3 Feb 2026 by Ada');
    await expect(created.querySelector('time')).toHaveAttribute('title');
    const items = canvas.getAllByRole('listitem');
    await expect(items.map((item) => item.textContent)).toEqual([
      'example-org (opens in a new tab) · Selected repositories',
    ]);
    const install = canvas.getByRole('link', {
      name: newTab('Install on GitHub'),
    });
    await expect(install).toHaveAttribute('href', someApp.installUrl);
    await expect(install).toHaveAttribute('data-primary', 'true');
    await expect(install).toHaveClass('fd-control', 'fd-dialog-button');
    await expect(
      canvas.getByRole('button', { name: 'Forget app' }),
    ).toBeEnabled();
  },
};

export const TwoInstallations: Story = {
  name: 'An app installed on two accounts, in the API order',
  args: { app: appWithTwo },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list');
    await expect(
      canvas.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'example-org (opens in a new tab) · Selected repositories',
      'ada-example (opens in a new tab) · All repositories',
    ]);
    await expect(
      canvas.getByRole('link', { name: newTab('ada-example') }),
    ).toHaveAttribute('href', 'https://github.com/settings/installations/12');
  },
};

export const NotInstalled: Story = {
  name: 'An app with no installation: Not installed yet',
  args: { app: appNotInstalled },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(NOT_INSTALLED),
    ).toBeVisible();
    await expect(within(canvasElement).queryByRole('list')).toBeNull();
  },
};

export const InstallationsError: Story = {
  name: 'Installations unreadable: the error, creator deleted',
  args: { app: appInstallationsFailed },
  play: async ({ canvasElement }) => {
    const error = await within(canvasElement).findByText(
      "GitHub refused the app's credentials: connect it again",
    );
    await expect(error).toHaveClass('fd-github-app-error');
    await expect(
      within(canvasElement).getByText(/^Created on/),
    ).toHaveTextContent(/^Created on 3 Feb 2026$/);
  },
};

export const OpensForget: Story = {
  name: 'Forget app opens the dialog for this app',
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Forget app' }),
    );
    await expect(args.forget.open).toHaveBeenCalledWith(someApp.name);
  },
};
