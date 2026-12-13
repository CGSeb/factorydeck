import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { renderAnchor } from './components/link.ts';
import {
  githubNoToken,
  githubWithToken,
  selfHostedUnknown,
} from './git-host-token-fixtures.ts';
import { TokenStateLine } from './TokenStateLine.tsx';

const meta = {
  component: TokenStateLine,
  args: {
    project: { ...githubWithToken, tokenSource: 'project' },
    link: { href: '/projects#default-tokens', renderLink: renderAnchor },
  },
} satisfies Meta<typeof TokenStateLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OwnToken: Story = {
  name: 'Its own token: date and manager',
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'Token set on 3 Feb 2026 by Ada',
    );
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const UsesDefault: Story = {
  name: 'Uses the default token of its host',
  args: { project: { ...githubNoToken, tokenSource: 'default' } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'Uses the default token of github.com',
    );
    await expect(
      within(canvasElement).getByRole('link', { name: 'default token' }),
    ).toHaveAttribute('href', '/projects#default-tokens');
  },
};

export const NoTokenAtAll: Story = {
  name: 'No token · or set a default token',
  args: { project: { ...githubNoToken, tokenSource: null } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(
      'No token · or set a default token',
    );
    await expect(
      within(canvasElement).getByRole('link', { name: 'set a default token' }),
    ).toHaveAttribute('href', '/projects#default-tokens');
  },
};

export const OtherHost: Story = {
  name: 'No token on another host: no link',
  args: { project: { ...selfHostedUnknown, tokenSource: null } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(/^No token$/);
    await expect(within(canvasElement).queryByRole('link')).toBeNull();
  },
};

export const UsesGithubApp: Story = {
  name: 'Uses the GitHub App',
  args: { project: { ...githubNoToken, tokenSource: 'app' } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent(/^Uses the GitHub App$/);
    await expect(
      within(canvasElement).getByRole('link', { name: 'GitHub App' }),
    ).toHaveAttribute('href', '/projects#github-app');
  },
};
