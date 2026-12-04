import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE } from './auth-api.ts';
import {
  fleetToken,
  pendingRevoke,
  revokeAnswer,
  someTokens,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import {
  FAST,
  answers,
  hasSection,
  section,
  tokenSources,
} from './runner-tokens-story.ts';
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

const ASKED = 'Every runner that uses it stops: 2 online now.';
const RELOADED = 'Every runner that uses it stops: 5 online now.';

async function askToRevoke(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: 'Revoke build-fleet' }),
  );
  return canvas.getByRole('dialog', { name: 'Revoke build-fleet?' });
}

export const CountKeptOnUnreachable: Story = {
  name: 'Revoke dialog keeps the last loaded count on a 503',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.3 }),
    tokens: tokenSources(
      answers(
        tokensResponse(someTokens),
        tokensResponse([{ ...fleetToken, runners: 5 }]),
        { status: 'unreachable' },
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRevoke(canvasElement);
    await expect(dialog).toHaveTextContent(ASKED);
    await waitFor(() => expect(dialog).toHaveTextContent(RELOADED), {
      timeout: 3000,
    });
    await waitFor(
      () => expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(3),
      { timeout: 3000 },
    );
    await expect(
      await within(await section(canvasElement)).findByText(
        DATABASE_UNREACHABLE,
      ),
    ).toBeVisible();
    await expect(dialog).toHaveTextContent(RELOADED);
  },
};

export const StopsAfterRefusal: Story = {
  name: 'No more requests after a 403',
  args: {
    loadRunners: runnersLoaderOf(FAST),
    tokens: tokenSources(
      answers(tokensResponse(someTokens), { status: 'forbidden' }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
    await expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2);
  },
};

export const RevokeKeptOnRefusal: Story = {
  name: 'Revoke dialog stays open when a reload is refused (403)',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.6 }),
    tokens: {
      ...tokenSources(
        answers(tokensResponse(someTokens), { status: 'forbidden' }),
      ),
      revokeToken: fn(
        revokeAnswer({ status: 'failed', message: 'Managers only' }),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await askToRevoke(canvasElement);
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
    await expect(canvas.getByRole('dialog')).toBe(dialog);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Managers only',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

export const RevokeInFlightOnRefusal: Story = {
  name: 'Revoke in flight when a reload is refused (403)',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.6 }),
    tokens: {
      ...tokenSources(
        answers(tokensResponse(someTokens), { status: 'forbidden' }),
      ),
      revokeToken: fn(pendingRevoke()),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
    await expect(
      within(dialog).getByRole('button', { name: 'Revoking…' }),
    ).toBeDisabled();
  },
};
