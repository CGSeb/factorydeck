import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  pendingTokens,
  someTokens,
  tokensLoaderOf,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import { tokenSources } from './runner-tokens-story.ts';
import { RunnerTokensSection } from './RunnerTokensSection.tsx';
import { RUNNERS_NOW, RUNNERS_ORIGIN } from './runners-fixtures.ts';

const meta = {
  component: RunnerTokensSection,
  args: {
    ...tokenSources(),
    refreshSeconds: 3600,
    origin: RUNNERS_ORIGIN,
    copy: () => Promise.resolve(),
    now: RUNNERS_NOW,
    page: createRef<HTMLElement>(),
    onChanged: fn(),
  },
} satisfies Meta<typeof RunnerTokensSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const List: Story = {
  args: { loadTokens: tokensLoaderOf(tokensResponse(someTokens)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('build-fleet')).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'Revoke nightly' }),
    ).toBeVisible();
  },
};

export const Empty: Story = {
  args: { loadTokens: tokensLoaderOf(tokensResponse([])) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('No runner token yet.'),
    ).toBeVisible();
  },
};

export const Loading: Story = {
  args: { loadTokens: pendingTokens() },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Loading…')).toBeVisible();
  },
};

export const Unreachable: Story = {
  args: { loadTokens: tokensLoaderOf({ status: 'unreachable' }) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
  },
};

export const OpensTheDialog: Story = {
  name: 'New token opens the dialog',
  args: { loadTokens: tokensLoaderOf(tokensResponse(someTokens)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('build-fleet');
    await userEvent.click(canvas.getByRole('button', { name: 'New token' }));
    await expect(
      canvas.getByRole('dialog', { name: 'New runner token' }),
    ).toBeVisible();
  },
};
