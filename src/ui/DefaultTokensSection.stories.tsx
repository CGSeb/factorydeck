import type { Meta, StoryObj } from '@storybook/react-vite';
import { Link } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import type { SaveDefaultTokenOutcome } from './default-tokens-api.ts';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  githubSet,
  gitlabNone,
  pendingDefaultRemove,
  pendingDefaultSave,
  tokenBlock,
} from './default-tokens-fixtures.ts';
import { DefaultTokensSection } from './DefaultTokensSection.tsx';
import { NO_KEY_MESSAGE } from './git-host-view.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';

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
        {
          path: '/projects',
          element: (
            <>
              <Link to="/elsewhere">Elsewhere</Link>
              <Story />
            </>
          ),
        },
        { path: '/elsewhere', element: <p>Another page</p> },
      ]),
  ],
} satisfies Meta<typeof DefaultTokensSection>;

export default meta;

type Story = StoryObj<typeof meta>;

async function typeIn(
  canvasElement: HTMLElement,
  token = 'ghp_example',
): Promise<HTMLElement> {
  const github = await tokenBlock(canvasElement);
  const field = within(github).getByLabelText('Token');
  await waitFor(async () => {
    await expect(field).toBeEnabled();
  });
  await userEvent.type(field, token);
  return github;
}

async function saveTyped(canvasElement: HTMLElement): Promise<HTMLElement> {
  const github = await typeIn(canvasElement);
  await userEvent.click(
    within(github).getByRole('button', { name: 'Save token' }),
  );
  return github;
}

const savedGate = storyGate();

export const Saved: Story = {
  name: 'Saved: Token checked., the field empties and the state follows',
  args: {
    loadDefaultTokens: heldAfterFirst(savedGate, (call) =>
      defaultTokensView([call === 1 ? githubNone : githubSaved, gitlabNone]),
    ),
    saveDefaultToken: fn(
      defaultSaverOf({ status: 'saved', token: githubSaved }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const github = await saveTyped(canvasElement);
    await expect(
      await within(github).findByText('Token checked.'),
    ).toBeVisible();
    await expect(args.saveDefaultToken).toHaveBeenCalledWith(
      'github.com',
      'ghp_example',
    );
    await expect(within(github).getByLabelText('Token')).toHaveValue('');
    await expect(within(github).getByText(/^Token set on/)).toHaveTextContent(
      'Token set on 12 Mar 2026 by Grace · used by 1 project',
    );
    await expect(args.onChanged).toHaveBeenCalledTimes(1);
    await userEvent.type(within(github).getByLabelText('Token'), 'x');
    await expect(within(github).queryByText('Token checked.')).toBeNull();
    savedGate.open();
  },
};

export const Checking: Story = {
  name: 'Checking: both buttons disabled, the field stays enabled',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubSet, gitlabNone]),
    ),
    saveDefaultToken: pendingDefaultSave(),
  },
  play: async ({ canvasElement }) => {
    const github = await saveTyped(canvasElement);
    const checking = await within(github).findByRole('button', {
      name: 'Checking…',
    });
    await expect(checking).toBeDisabled();
    await expect(
      within(github).getByRole('button', { name: 'Remove token' }),
    ).toBeDisabled();
    await expect(within(github).getByLabelText('Token')).toBeEnabled();
    const gitlab = await tokenBlock(canvasElement, 'gitlab.com');
    await expect(
      within(gitlab).getByRole('button', { name: 'Save token' }),
    ).toHaveTextContent('Save token');
  },
};

function failing(outcome: SaveDefaultTokenOutcome): Story {
  return {
    args: { saveDefaultToken: defaultSaverOf(outcome) },
    play: async ({ canvasElement }) => {
      const github = await saveTyped(canvasElement);
      if (outcome.status === 'saved') return;
      await expect(
        await within(github).findByText(outcome.message),
      ).toBeVisible();
      await expect(within(github).getByLabelText('Token')).toHaveValue(
        'ghp_example',
      );
      await expect(within(github).getByLabelText('Token')).toHaveAttribute(
        'aria-invalid',
        'false',
      );
    },
  };
}

export const DatabaseUnreachable: Story = {
  name: 'Save failed: database unreachable',
  ...failing({ status: 'failed', message: DATABASE_UNREACHABLE }),
};

export const ServerUnreachable: Story = {
  name: 'Save failed: the server is out of reach',
  ...failing({ status: 'failed', message: SERVER_UNREACHABLE }),
};

export const CliMissing: Story = {
  name: 'Save failed: the CLI is missing on the server',
  ...failing({ status: 'failed', message: 'gh not found on the server' }),
};

export const KeyRefused: Story = {
  name: 'Save failed: no secret key, Save token stays disabled',
  args: {
    saveDefaultToken: defaultSaverOf({
      status: 'no-key',
      message: 'No secret key: set FACTORYDECK_SECRET_KEY',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const github = await saveTyped(canvasElement);
    await expect(
      await within(github).findByText(
        'No secret key: set FACTORYDECK_SECRET_KEY',
      ),
    ).toBeVisible();
    await expect(canvas.getAllByText(NO_KEY_MESSAGE)).toHaveLength(1);
    await expect(
      within(github).getByRole('button', { name: 'Save token' }),
    ).toBeDisabled();
  },
};

export const RemoveFailed: Story = {
  name: 'Remove failed: the message stays in the dialog',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubSet, gitlabNone]),
    ),
    removeDefaultToken: defaultRemoverOf({
      status: 'failed',
      message: DATABASE_UNREACHABLE,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const github = await tokenBlock(canvasElement);
    const remove = within(github).getByRole('button', { name: 'Remove token' });
    await waitFor(async () => {
      await expect(remove).toBeEnabled();
    });
    await userEvent.click(remove);
    const dialog = await canvas.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove token' }),
    );
    await expect(
      await within(dialog).findByText(DATABASE_UNREACHABLE),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

export const Removing: Story = {
  name: 'Removing: the button reads Removing…',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubSet, gitlabNone]),
    ),
    removeDefaultToken: pendingDefaultRemove(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const github = await tokenBlock(canvasElement);
    const remove = within(github).getByRole('button', { name: 'Remove token' });
    await waitFor(async () => {
      await expect(remove).toBeEnabled();
    });
    await userEvent.click(remove);
    const dialog = await canvas.findByRole('dialog', {
      name: 'Remove the default token of github.com?',
    });
    await expect(
      within(dialog).getByText(
        '2 projects without their own token stop updating.',
      ),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove token' }),
    );
    await expect(
      await within(dialog).findByRole('button', { name: 'Removing…' }),
    ).toBeDisabled();
  },
};

export const RefreshKeepsToken: Story = {
  name: 'Refresh: a typed token stays',
  args: {
    loadDefaultTokens: fn(
      defaultTokensLoaderOf(
        defaultTokensView([githubNone, gitlabNone], true, 0.05),
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const github = await typeIn(canvasElement);
    await afterRefreshes([args.loadDefaultTokens]);
    await expect(within(github).getByLabelText('Token')).toHaveValue(
      'ghp_example',
    );
  },
};

export const LeavePrompt: Story = {
  name: 'Leave prompt: a typed token asks Leave without saving the token?',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await typeIn(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
    const dialog = await canvas.findByRole('dialog', {
      name: 'Leave without saving the token?',
    });
    await expect(
      within(dialog).getByText('The token you typed is not saved.'),
    ).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
    await userEvent.click(
      within(await canvas.findByRole('dialog')).getByRole('button', {
        name: 'Leave',
      }),
    );
    await expect(await canvas.findByText('Another page')).toBeVisible();
  },
};

export const NoLeavePromptOnceSaved: Story = {
  name: 'Leave prompt: none once the token is saved',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const github = await saveTyped(canvasElement);
    await within(github).findByText('Token checked.');
    await userEvent.click(canvas.getByRole('link', { name: 'Elsewhere' }));
    await expect(await canvas.findByText('Another page')).toBeVisible();
  },
};
