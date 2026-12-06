import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { GitHostSection } from './GitHostSection.tsx';
import {
  githubNoToken,
  githubWithToken,
  savedToken,
  selfHostedUnknown,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import { GitHostHarness, saveTyped } from './git-host-story.ts';

const usingDefault = { ...githubNoToken, tokenSource: 'default' } as const;
const withoutAny = { ...githubNoToken, tokenSource: null } as const;
const ownToken = { ...githubWithToken, tokenSource: 'project' } as const;

const meta = {
  component: GitHostSection,
  args: {
    project: usingDefault,
    secretKey: true,
    saveToken: fn(tokenSaverOf(savedToken)),
    removeToken: fn(tokenRemoverOf({ status: 'removed' })),
    onSaved: fn(),
    defaultTokens: { 'github.com': true, 'gitlab.com': false },
  },
  render: (args) => <GitHostHarness {...args} />,
} satisfies Meta<typeof GitHostSection>;

export default meta;

type Story = StoryObj<typeof meta>;

function stateLine(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-git-host-state');
}

export const UsesDefaultToken: Story = {
  name: 'Uses the default token of github.com',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(stateLine(canvasElement)).toHaveTextContent(
      'Uses the default token of github.com',
    );
    await expect(
      canvas.getByRole('link', { name: 'default token' }),
    ).toHaveAttribute('href', '/projects#default-tokens');
    await expect(
      canvas.getByRole('button', { name: 'Remove token' }),
    ).toBeDisabled();
  },
};

export const SavingOwnTokenWins: Story = {
  name: 'Uses the default token: saving its own token shows it at once',
  play: async ({ canvasElement, args }) => {
    await saveTyped(canvasElement);
    await waitFor(async () => {
      await expect(stateLine(canvasElement)).toHaveTextContent(
        'Token set on 12 Mar 2026 by Grace',
      );
    });
    await expect(args.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ tokenSet: true, tokenSource: 'project' }),
    );
    await expect(
      within(canvasElement).getByRole('button', { name: 'Remove token' }),
    ).toBeEnabled();
  },
};

export const NoTokenAtAll: Story = {
  name: 'No token · or set a default token',
  args: {
    project: withoutAny,
    defaultTokens: { 'github.com': false, 'gitlab.com': false },
  },
  play: async ({ canvasElement }) => {
    await expect(stateLine(canvasElement)).toHaveTextContent(
      'No token · or set a default token',
    );
    await expect(
      within(canvasElement).getByRole('link', { name: 'set a default token' }),
    ).toHaveAttribute('href', '/projects#default-tokens');
  },
};

export const OtherHostNoToken: Story = {
  name: 'No token on another host: no default token to set',
  args: { project: { ...selfHostedUnknown, tokenSource: null } },
  play: async ({ canvasElement }) => {
    await expect(stateLine(canvasElement)).toHaveTextContent(/^No token$/);
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const RemoveWithDefaultBehind: Story = {
  name: 'Remove dialog: its own token, with a default token behind it',
  args: { project: ownToken },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove token' }));
    const dialog = await canvas.findByRole('dialog', {
      name: 'Remove the git host token of Billing?',
    });
    await expect(
      within(dialog).getByText('It then uses the default token of github.com.'),
    ).toBeVisible();
    await expect(
      within(dialog).queryByText('Its issues and pull requests stop updating.'),
    ).toBeNull();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove token' }),
    );
    await waitFor(async () => {
      await expect(stateLine(canvasElement)).toHaveTextContent(
        'Uses the default token of github.com',
      );
    });
    await expect(args.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ tokenSet: false, tokenSource: 'default' }),
    );
  },
};

export const RemoveWithoutDefault: Story = {
  name: 'Remove dialog: its own token, no default token behind it',
  args: {
    project: ownToken,
    defaultTokens: { 'github.com': false, 'gitlab.com': true },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove token' }));
    const dialog = await canvas.findByRole('dialog');
    await expect(
      within(dialog).getByText('Its issues and pull requests stop updating.'),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove token' }),
    );
    await waitFor(async () => {
      await expect(stateLine(canvasElement)).toHaveTextContent(
        'No token · or set a default token',
      );
    });
  },
};
