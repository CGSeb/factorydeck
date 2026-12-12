import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { DefaultToken, DefaultTokenHost } from './default-tokens-api.ts';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  gitlabNone,
  tokenBlock,
} from './default-tokens-fixtures.ts';
import { DefaultTokensSection } from './DefaultTokensSection.tsx';
import type { WriteAccess } from './git-host-token-api.ts';
import { readOnlyWarning } from './git-host-view.ts';
import { memoryDataRouter } from './story-router.ts';

const CHECKED = 'Token checked.';

const gitlabSaved: DefaultToken = {
  ...gitlabNone,
  tokenSet: true,
  tokenSetAt: '2026-03-12T09:30:00Z',
  tokenSetBy: { name: 'Grace' },
};

function saverOf(writeAccess: WriteAccess | undefined) {
  return fn((host: DefaultTokenHost) =>
    defaultSaverOf({
      status: 'saved',
      token: host === 'github.com' ? githubSaved : gitlabSaved,
      ...(writeAccess === undefined ? {} : { writeAccess }),
    })(host, ''),
  );
}

const meta = {
  component: DefaultTokensSection,
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone]),
    ),
    saveDefaultToken: saverOf('no'),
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

async function save(
  canvasElement: HTMLElement,
  host: DefaultTokenHost,
  token: string,
): Promise<HTMLElement> {
  const block = await tokenBlock(canvasElement, host);
  const field = within(block).getByLabelText('Token');
  await waitFor(async () => {
    await expect(field).toBeEnabled();
  });
  await userEvent.type(field, token);
  await userEvent.click(
    within(block).getByRole('button', { name: 'Save token' }),
  );
  return block;
}

async function expectWarning(
  block: HTMLElement,
  warning: string,
): Promise<void> {
  const checked = await within(block).findByText(CHECKED);
  const status = checked.closest('[role="status"]');
  if (!(status instanceof HTMLElement)) throw new Error('No live region');
  const line = within(status).getByText(warning);
  await expect(line.tagName).toBe('P');
  await expect(line).toHaveClass('fd-tracker-warning');
  await expect(line.closest('.fd-git-host-actions')).not.toBeNull();
}

export const GitHubReadOnly: Story = {
  name: 'Read-only github.com token: warning under the buttons, gone at the next edit',
  play: async ({ canvasElement }) => {
    const github = await save(canvasElement, 'github.com', 'ghp_read');
    await expectWarning(github, readOnlyWarning('github'));
    const gitlab = await tokenBlock(canvasElement, 'gitlab.com');
    await expect(within(gitlab).queryByRole('status')).toBeEmptyDOMElement();
    await userEvent.type(within(github).getByLabelText('Token'), 'x');
    await expect(within(github).queryByText(CHECKED)).toBeNull();
    await expect(
      within(github).queryByText(readOnlyWarning('github')),
    ).toBeNull();
  },
};

export const GitLabReadOnly: Story = {
  name: 'Read-only gitlab.com token: api scope warning, gone when the token is removed',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabSaved]),
    ),
  },
  play: async ({ canvasElement }) => {
    const gitlab = await save(canvasElement, 'gitlab.com', 'glpat-read');
    await expectWarning(gitlab, readOnlyWarning('gitlab'));
    const remove = within(gitlab).getByRole('button', { name: 'Remove token' });
    await waitFor(async () => {
      await expect(remove).toBeEnabled();
    });
    await userEvent.click(remove);
    const dialog = within(await within(canvasElement).findByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Remove token' }));
    await waitFor(async () => {
      await expect(
        within(gitlab).queryByText(readOnlyWarning('gitlab')),
      ).toBeNull();
    });
    await expect(within(gitlab).queryByText(CHECKED)).toBeNull();
  },
};

export const Unknown: Story = {
  name: 'Write access unknown: Token checked only',
  args: { saveDefaultToken: saverOf('unknown') },
  play: async ({ canvasElement }) => {
    const github = await save(canvasElement, 'github.com', 'github_pat_x');
    const checked = await within(github).findByText(CHECKED);
    const status = checked.closest('[role="status"]');
    await expect(status?.querySelector('p')).toBeNull();
  },
};
