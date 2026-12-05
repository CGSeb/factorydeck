import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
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
  heldAnswers,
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
import { storyGate } from './story-gate.ts';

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

const countKept = storyGate();

export const CountKeptOnUnreachable: Story = {
  name: 'Revoke dialog keeps the last loaded count on a 503',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.3 }),
    tokens: tokenSources(
      heldAnswers(
        countKept,
        tokensResponse(someTokens),
        tokensResponse([{ ...fleetToken, runners: 5 }]),
        { status: 'unreachable' },
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRevoke(canvasElement);
    await expect(dialog).toHaveTextContent(ASKED);
    countKept.open();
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
    loadRunners: fn(runnersLoaderOf(FAST)),
    tokens: tokenSources(
      answers(tokensResponse(someTokens), { status: 'forbidden' }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
    await expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2);
    const runnerLoads = mocked(args.loadRunners).mock.calls.length;
    await waitFor(
      () =>
        expect(mocked(args.loadRunners).mock.calls.length).toBeGreaterThan(
          runnerLoads + 3,
        ),
      { timeout: 3000 },
    );
    await expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2);
  },
};

const revokeKept = storyGate();

export const RevokeKeptOnRefusal: Story = {
  name: 'Revoke dialog stays open when a reload is refused (403)',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.6 }),
    tokens: {
      ...tokenSources(
        heldAnswers(revokeKept, tokensResponse(someTokens), {
          status: 'forbidden',
        }),
      ),
      revokeToken: fn(
        revokeAnswer({ status: 'failed', message: 'Managers only' }),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = await askToRevoke(canvasElement);
    revokeKept.open();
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

const revokeInFlight = storyGate();

export const RevokeInFlightOnRefusal: Story = {
  name: 'Revoke in flight when a reload is refused (403)',
  args: {
    loadRunners: runnersLoaderOf({ ...FAST, refreshSeconds: 0.6 }),
    tokens: {
      ...tokenSources(
        heldAnswers(revokeInFlight, tokensResponse(someTokens), {
          status: 'forbidden',
        }),
      ),
      revokeToken: fn(pendingRevoke()),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    revokeInFlight.open();
    await waitFor(() => expect(hasSection(canvasElement)).toBe(false), {
      timeout: 3000,
    });
    await expect(
      within(dialog).getByRole('button', { name: 'Revoking…' }),
    ).toBeDisabled();
  },
};
