import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { SERVER_UNREACHABLE } from './auth-api.ts';
import {
  STORY_TOKEN,
  createAnswer,
  someTokens,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import { answers, hasSection, tokenSources } from './runner-tokens-story.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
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
      'all',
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

export const CreatedThenDemoted: Story = {
  name: 'Created token stays shown when the reload is refused (403)',
  args: {
    tokens: tokenSources(
      answers(tokensResponse(someTokens), { status: 'forbidden' }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dialog = await openNewToken(canvasElement);
    await userEvent.type(within(dialog).getByLabelText('Name'), 'fleet-2');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create' }),
    );
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false));
    const shown = canvas.getByRole('dialog', { name: 'New runner token' });
    await expect(
      within(shown).getByLabelText('Token', { exact: true }),
    ).toHaveValue(STORY_TOKEN);
    await userEvent.click(within(shown).getByRole('button', { name: 'Done' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

export const CreatedUnreadable: Story = {
  name: 'Created with an unreadable answer',
  args: {
    loadRunners: fn(runnersLoaderOf(runnersResponse(someRunners))),
    tokens: {
      ...tokenSources(),
      createToken: fn(
        createAnswer({
          status: 'failed',
          message: SERVER_UNREACHABLE,
          stored: true,
        }),
      ),
    },
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await openNewToken(canvasElement);
    await userEvent.type(within(dialog).getByLabelText('Name'), 'fleet-2');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Create' }),
    );
    await expect(
      await within(dialog).findByText(SERVER_UNREACHABLE),
    ).toBeVisible();
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Create' }),
    ).toBeEnabled();
  },
};
