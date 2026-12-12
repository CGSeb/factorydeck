import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  gitlabNone,
  pendingDefaultSave,
  pendingDefaultTokens,
  tokenBlock,
} from './default-tokens-fixtures.ts';
import { DefaultTokensSection } from './DefaultTokensSection.tsx';
import { NO_KEY_MESSAGE } from './git-host-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import { memoryDataRouter } from './story-router.ts';
import { expectNoTokenLink, expectTokenLink } from './token-link-story.ts';
import { defaultTokenLink } from './token-links.ts';

const meta = {
  component: DefaultTokensSection,
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone]),
    ),
    saveDefaultToken: defaultSaverOf({ status: 'saved', token: githubSaved }),
    removeDefaultToken: defaultRemoverOf({ status: 'removed' }),
    onChanged: fn(),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects', [
        { path: '/projects', element: <Story /> },
      ]),
  ],
} satisfies Meta<typeof DefaultTokensSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function expectBothLinks(canvasElement: HTMLElement): Promise<void> {
  await expectTokenLink(
    await tokenBlock(canvasElement),
    defaultTokenLink('github.com'),
  );
  await expectTokenLink(
    await tokenBlock(canvasElement, 'gitlab.com'),
    defaultTokenLink('gitlab.com'),
  );
}

export const Loaded: Story = {
  name: 'Links: a create link and its hint under each Token field',
  play: async ({ canvasElement }) => {
    const github = await tokenBlock(canvasElement);
    await waitFor(async () => {
      await expect(within(github).getByLabelText('Token')).toBeEnabled();
    });
    await expectBothLinks(canvasElement);
  },
};

export const Loading: Story = {
  name: 'Links: shown while the blocks read Loading…',
  args: { loadDefaultTokens: pendingDefaultTokens() },
  play: async ({ canvasElement }) => {
    const github = await tokenBlock(canvasElement);
    await expect(within(github).getByText('Loading…')).toBeVisible();
    await expect(within(github).getByLabelText('Token')).toBeDisabled();
    await expectBothLinks(canvasElement);
  },
};

export const WithoutSecretKey: Story = {
  name: 'Links: shown without FACTORYDECK_SECRET_KEY',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone], false),
    ),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(NO_KEY_MESSAGE);
    await expectBothLinks(canvasElement);
  },
};

export const WhileSaving: Story = {
  name: 'Links: kept while Save token runs; opening one changes nothing',
  args: { saveDefaultToken: pendingDefaultSave() },
  play: async ({ canvasElement }) => {
    const github = await tokenBlock(canvasElement);
    const field = within(github).getByLabelText('Token');
    await waitFor(async () => {
      await expect(field).toBeEnabled();
    });
    const link = within(github).getByRole('link', {
      name: 'Create a token on GitHub (opens in a new tab)',
    });
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await userEvent.click(link);
    await expect(field).toHaveValue('');
    await expect(
      within(github).getByRole('button', { name: 'Save token' }),
    ).toBeDisabled();
    await userEvent.type(field, 'ghp_example');
    await userEvent.click(
      within(github).getByRole('button', { name: 'Save token' }),
    );
    await within(github).findByRole('button', { name: 'Checking…' });
    await expectBothLinks(canvasElement);
  },
};

export const Unreachable: Story = {
  name: 'Links: none while the database is unreachable',
  args: {
    loadDefaultTokens: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(UNREACHABLE_MESSAGE);
    await expectNoTokenLink(canvasElement);
  },
};

export const Refused: Story = {
  name: 'Links: the refusal shows under the hint, both describe the field',
  args: {
    saveDefaultToken: defaultSaverOf({
      status: 'invalid',
      message: 'Bad token',
    }),
  },
  play: async ({ canvasElement }) => {
    const github = await tokenBlock(canvasElement);
    const field = within(github).getByLabelText('Token');
    await waitFor(async () => {
      await expect(field).toBeEnabled();
    });
    await userEvent.type(field, 'ghp_example');
    await userEvent.click(
      within(github).getByRole('button', { name: 'Save token' }),
    );
    await within(github).findByText('Bad token');
    await expectTokenLink(github, defaultTokenLink('github.com'), 'Bad token');
  },
};
