import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { SERVER_UNREACHABLE } from './auth-api.ts';
import {
  fleetToken,
  pendingRevoke,
  revokeAnswer,
  someTokens,
  tokensLoaderOf,
  tokensResponse,
  unusedToken,
} from './runner-tokens-fixtures.ts';
import {
  FAST,
  answers,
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

async function askToRevoke(
  canvasElement: HTMLElement,
  name = 'build-fleet',
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.click(
    await canvas.findByRole('button', { name: `Revoke ${name}` }),
  );
  return canvas.getByRole('dialog', { name: `Revoke ${name}?` });
}

export const RevokeDialog: Story = {
  name: 'Revoke dialog',
  args: { tokens: tokenSources() },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRevoke(canvasElement);
    await expect(dialog).toHaveTextContent(
      'Every runner that uses it stops: 2 online now.',
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    ).toHaveAttribute('data-danger', 'true');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    await expect(args.tokens?.revokeToken).not.toHaveBeenCalled();
  },
};

export const RevokeCountFollowsReloads: Story = {
  name: 'Revoke dialog follows each reload',
  args: {
    loadRunners: runnersLoaderOf(FAST),
    tokens: tokenSources(
      answers(
        tokensResponse(someTokens),
        tokensResponse([{ ...fleetToken, runners: 5 }]),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement);
    await waitFor(() =>
      expect(dialog).toHaveTextContent(
        'Every runner that uses it stops: 5 online now.',
      ),
    );
  },
};

export const Revoking: Story = {
  args: {
    tokens: { ...tokenSources(), revokeToken: fn(pendingRevoke()) },
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRevoke(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await expect(
      within(dialog).getByRole('button', { name: 'Revoking…' }),
    ).toBeDisabled();
    await expect(args.tokens?.revokeToken).toHaveBeenCalledWith(3);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(within(canvasElement).getByRole('dialog')).toBeVisible();
  },
};

export const Revoked: Story = {
  args: {
    loadRunners: fn(runnersLoaderOf(runnersResponse(someRunners))),
    tokens: tokenSources(),
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await askToRevoke(canvasElement, 'nightly');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(tokenNames(canvasElement)).toEqual(['build-fleet', 'spare']),
    );
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Revoke spare' }),
      ).toHaveFocus(),
    );
  },
};

export const RevokedLast: Story = {
  name: 'Revoked the only token',
  args: {
    tokens: tokenSources(tokensLoaderOf(tokensResponse([unusedToken]))),
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement, 'spare');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await expect(
      await within(await section(canvasElement)).findByText(
        'No runner token yet.',
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(canvasElement.querySelector('.fd-runners-page')).toHaveFocus(),
    );
  },
};

export const RevokedLastOfSeveral: Story = {
  name: 'Revoked the last of several tokens',
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement, 'spare');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(tokenNames(canvasElement)).toEqual(['build-fleet', 'nightly']),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: 'Revoke nightly' }),
      ).toHaveFocus(),
    );
  },
};

export const RevokeRefused: Story = {
  name: 'Revoke refused',
  args: {
    tokens: {
      ...tokenSources(),
      revokeToken: fn(
        revokeAnswer({ status: 'failed', message: 'Managers only' }),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Managers only',
    );
    await expect(tokenNames(canvasElement)).toHaveLength(3);
  },
};

export const RevokeUnreachable: Story = {
  name: 'Revoke without an answer',
  args: {
    tokens: {
      ...tokenSources(),
      revokeToken: fn(
        revokeAnswer({ status: 'failed', message: SERVER_UNREACHABLE }),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const dialog = await askToRevoke(canvasElement);
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Revoke' }),
    );
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      SERVER_UNREACHABLE,
    );
  },
};
