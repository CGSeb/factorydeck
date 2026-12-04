import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  STORY_TOKEN,
  pendingTokens,
  someTokens,
  tokensLoaderOf,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import {
  FAST,
  answers,
  hasSection,
  section,
  tokenNames,
  tokenSources,
} from './runner-tokens-story.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
  someRunners,
  tokenRunner,
} from './runners-fixtures.ts';
import { RunnersPage } from './RunnersPage.tsx';

const meta = {
  component: RunnersPage,
  args: {
    loadRunners: runnersLoaderOf(runnersResponse(someRunners)),
    removeRunner: removeAnswer({ status: 'removed' }),
    tokens: tokenSources(),
    manager: true,
    origin: RUNNERS_ORIGIN,
    now: RUNNERS_NOW,
    copy: () => Promise.resolve(),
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

export const TokenList: Story = {
  name: 'Token list',
  args: {
    loadRunners: runnersLoaderOf(
      runnersResponse([tokenRunner, ...someRunners]),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = await canvas.findByRole('table', { name: 'Runner tokens' });
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Name',
      'Created by',
      'Created',
      'Last used',
      'Runners online',
      'Actions',
    ]);
    await expect(tokenNames(canvasElement)).toEqual([
      'build-fleet',
      'nightly',
      'spare',
    ]);
    const spare = within(table).getAllByRole('row')[3] ?? table;
    await expect(within(spare).getByText('Never')).toBeVisible();
    await expect(within(spare).getByText('0')).toBeVisible();
    await expect(within(spare).getByText('2 h ago')).toHaveAttribute('title');
    await expect(
      within(table).getByRole('button', { name: 'Revoke spare' }),
    ).toBeVisible();
    await expect(
      within(await section(canvasElement)).getByRole('heading', {
        level: 2,
        name: 'Runner tokens',
      }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('button', { name: 'New token' }),
    ).toBeVisible();
    await expect(canvas.getByText('build-fleet (token)')).toBeVisible();
  },
};

export const NoToken: Story = {
  name: 'Empty',
  args: { tokens: tokenSources(tokensLoaderOf(tokensResponse([]))) },
  play: async ({ canvasElement }) => {
    const region = await section(canvasElement);
    await expect(
      await within(region).findByText('No runner token yet.'),
    ).toBeVisible();
    await expect(
      within(region).getByRole('button', { name: 'New token' }),
    ).toBeVisible();
  },
};

export const TokensLoading: Story = {
  name: 'Loading',
  args: { tokens: tokenSources(pendingTokens()) },
  play: async ({ canvasElement }) => {
    const region = await section(canvasElement);
    await expect(within(region).getByText('Loading…')).toBeVisible();
    await expect(
      await within(canvasElement).findByText('build-box'),
    ).toBeVisible();
  },
};

export const TokensUnreachable: Story = {
  name: 'Database unreachable',
  args: { tokens: tokenSources(tokensLoaderOf({ status: 'unreachable' })) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(await section(canvasElement)).findByText(
        DATABASE_UNREACHABLE,
      ),
    ).toBeVisible();
  },
};

export const UnderTheEmptyState: Story = {
  name: 'Under the empty state',
  args: { loadRunners: runnersLoaderOf(runnersResponse([])) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByRole('region', { name: 'No runner yet.' });
    await expect(
      within(empty).getByText(
        'Or put a runner token in its .env: see Runner tokens below.',
      ),
    ).toBeVisible();
    await expect(
      await within(await section(canvasElement)).findByText('build-fleet'),
    ).toBeVisible();
  },
};

export const ForADev: Story = {
  name: 'For a dev',
  args: {
    manager: false,
    loadRunners: runnersLoaderOf(runnersResponse([])),
    tokens: tokenSources(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('region', { name: 'No runner yet.' }),
    ).toBeVisible();
    await expect(hasSection(canvasElement)).toBe(false);
    await expect(canvas.queryByText(/runner token in its .env/)).toBeNull();
    await expect(args.tokens?.loadTokens).not.toHaveBeenCalled();
  },
};

export const NoLongerAManager: Story = {
  name: 'Reload refused (403) hides the section',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.6 }),
    tokens: tokenSources(
      answers(tokensResponse(someTokens), { status: 'forbidden' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('nightly')).toBeVisible();
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
  },
};

export const ReloadWithoutAnswer: Story = {
  name: 'Reload without an answer keeps the rows',
  args: {
    loadRunners: runnersLoaderOf(FAST),
    tokens: tokenSources(answers(tokensResponse(someTokens), undefined)),
  },
  play: async ({ canvasElement, args }) => {
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await expect(tokenNames(canvasElement)).toEqual([
      'build-fleet',
      'nightly',
      'spare',
    ]);
  },
};

async function openNewToken(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await canvas.findByText('nightly');
  await userEvent.click(canvas.getByRole('button', { name: 'New token' }));
  return canvas.getByRole('dialog', { name: 'New runner token' });
}

export const CreateToken: Story = {
  name: 'Create a token',
  args: {
    loadRunners: fn(runnersLoaderOf(runnersResponse(someRunners))),
    tokens: tokenSources(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = await openNewToken(canvasElement);
    await userEvent.type(
      within(dialog).getByLabelText('Name'),
      'build-fleet-2',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create' }),
    );
    await expect(await within(dialog).findByLabelText('Token')).toHaveValue(
      STORY_TOKEN,
    );
    await expect(args.tokens?.createToken).toHaveBeenCalledWith(
      'build-fleet-2',
    );
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(canvas.queryByDisplayValue(STORY_TOKEN)).toBeNull();
    await expect(canvasElement.textContent).not.toContain(STORY_TOKEN);
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'New token' })).toHaveFocus(),
    );
  },
};

export const CreateCancelled: Story = {
  name: 'Create cancelled',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await openNewToken(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'New token' })).toHaveFocus(),
    );
  },
};
