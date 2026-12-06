import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import type {
  DefaultTokensView,
  RemoveDefaultToken,
} from './default-tokens-api.ts';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  githubSet,
  gitlabNone,
  gitlabSetAccountGone,
  pendingDefaultTokens,
  tokenBlock,
} from './default-tokens-fixtures.ts';
import { NO_KEY_MESSAGE } from './git-host-view.ts';
import { UNREACHABLE_MESSAGE } from './overview-api.ts';
import type { ListedProject } from './projects-api.ts';
import {
  projectsResponse,
  somePendingRemotes,
  someProjects,
} from './projects-list-fixtures.ts';
import { ProjectsPage } from './ProjectsPage.tsx';
import { memoryDataRouter } from './story-router.ts';

const sourced: ListedProject[] = someProjects.map((project) => ({
  ...project,
  tokenSource: project.tokenSet
    ? 'project'
    : project.slug === 'website'
      ? 'default'
      : null,
}));

const meta = {
  component: ProjectsPage,
  args: {
    loadProjects: fn(() =>
      Promise.resolve(projectsResponse(sourced, somePendingRemotes)),
    ),
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubSet, gitlabSetAccountGone]),
    ),
    saveDefaultToken: fn(
      defaultSaverOf({ status: 'saved', token: githubSaved }),
    ),
    removeDefaultToken: fn(defaultRemoverOf({ status: 'removed' })),
    onTokensChanged: fn(),
  },
  decorators: [
    (Story) =>
      memoryDataRouter('/projects', [
        { path: '/projects', element: <Story /> },
      ]),
  ],
} satisfies Meta<typeof ProjectsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function stateLines(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-git-host-state')].map(
    (line) => line.textContent,
  );
}

export const Loading: Story = {
  name: 'Default tokens: loading keeps both blocks in place',
  args: { loadDefaultTokens: pendingDefaultTokens() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Projects' });
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      'Default tokens',
      'GitHub · github.com',
      'GitLab · gitlab.com',
      'Remotes not added yet',
    ]);
    await expect(
      canvas.getByText(
        'Used by every project on that host that has no token of its own.',
      ),
    ).toBeVisible();
    await expect(stateLines(canvasElement)).toEqual(['Loading…', 'Loading…']);
    for (const field of canvas.getAllByLabelText('Token')) {
      await expect(field).toBeDisabled();
    }
    for (const button of [
      ...canvas.getAllByRole('button', { name: 'Save token' }),
      ...canvas.getAllByRole('button', { name: 'Remove token' }),
    ]) {
      await expect(button).toBeDisabled();
    }
  },
};

export const Unreachable: Story = {
  name: 'Default tokens: database unreachable',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf({
      status: 'unreachable',
      refreshSeconds: 3600,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(UNREACHABLE_MESSAGE)).toBeVisible();
    await expect(
      canvas.getByRole('heading', { name: 'Default tokens' }),
    ).toBeVisible();
    await expect(canvas.queryByLabelText('Token')).toBeNull();
    await expect(
      canvas.queryByRole('heading', { name: 'GitHub · github.com' }),
    ).toBeNull();
  },
};

export const BothSet: Story = {
  name: 'Default tokens: both set, and the table shows who uses them',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => {
      await expect(stateLines(canvasElement)).toEqual([
        'Token set on 3 Feb 2026 by Ada · used by 2 projects',
        'Token set on 3 Feb 2026 · used by 1 project',
      ]);
    });
    const github = await tokenBlock(canvasElement);
    await expect(within(github).getByText('3 Feb 2026')).toHaveAttribute(
      'title',
      expect.stringMatching(/^3 Feb, \d\d:\d\d$/),
    );
    const field = within(github).getByLabelText('Token');
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('type', 'password');
    await expect(field).toHaveAttribute('autocomplete', 'new-password');
    await expect(
      within(github).getByRole('button', { name: 'Remove token' }),
    ).toBeEnabled();
    const table = canvas.getByRole('table', { name: 'Projects' });
    await expect(within(table).getByText('GitHub · token')).toBeVisible();
    await expect(
      within(table).getByText('GitHub · default token'),
    ).toBeVisible();
    await expect(canvasElement.querySelector('#default-tokens')).not.toBeNull();
  },
};

export const NoneSet: Story = {
  name: 'Default tokens: none set, with no project',
  args: {
    loadProjects: fn(() => Promise.resolve(projectsResponse([]))),
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone]),
    ),
  },
  play: async ({ canvasElement }) => {
    await waitFor(async () => {
      await expect(stateLines(canvasElement)).toEqual(['No token', 'No token']);
    });
    const gitlab = await tokenBlock(canvasElement, 'gitlab.com');
    const save = within(gitlab).getByRole('button', { name: 'Save token' });
    await expect(save).toBeDisabled();
    await expect(
      within(gitlab).getByRole('button', { name: 'Remove token' }),
    ).toBeDisabled();
    await userEvent.type(within(gitlab).getByLabelText('Token'), '   ');
    await expect(save).toBeDisabled();
    await userEvent.type(within(gitlab).getByLabelText('Token'), 'x');
    await expect(save).toBeEnabled();
  },
};

export const SecretKeyMissing: Story = {
  name: 'Default tokens: the secret key is missing',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubSet, gitlabNone], false),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NO_KEY_MESSAGE)).toBeVisible();
    await expect(canvas.getAllByText(NO_KEY_MESSAGE)).toHaveLength(1);
    const github = await tokenBlock(canvasElement);
    await userEvent.type(within(github).getByLabelText('Token'), 'ghp_x');
    await expect(
      within(github).getByRole('button', { name: 'Save token' }),
    ).toBeDisabled();
    await expect(
      within(github).getByRole('button', { name: 'Remove token' }),
    ).toBeEnabled();
  },
};

export const BadToken: Story = {
  name: 'Default tokens: a Bad token refusal keeps the token',
  args: {
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone]),
    ),
    saveDefaultToken: fn(
      defaultSaverOf({ status: 'invalid', message: 'Bad token' }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const github = await tokenBlock(canvasElement);
    const field = within(github).getByLabelText('Token');
    await waitFor(async () => {
      await expect(field).toBeEnabled();
    });
    await userEvent.type(field, ' ghp_wrong ');
    await userEvent.click(
      within(github).getByRole('button', { name: 'Save token' }),
    );
    await expect(await within(github).findByText('Bad token')).toBeVisible();
    await expect(args.saveDefaultToken).toHaveBeenCalledWith(
      'github.com',
      'ghp_wrong',
    );
    await expect(field).toHaveValue(' ghp_wrong ');
    await expect(field).toHaveFocus();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(args.onTokensChanged).not.toHaveBeenCalled();
  },
};

function removingStore(): {
  loadDefaultTokens: () => Promise<DefaultTokensView>;
  removeDefaultToken: RemoveDefaultToken;
} {
  let reads = 0;
  let removed = false;
  return {
    loadDefaultTokens: () => {
      reads += 1;
      const github = removed
        ? githubNone
        : { ...githubSet, projects: reads === 1 ? 2 : 3 };
      return Promise.resolve(defaultTokensView([github, gitlabNone]));
    },
    removeDefaultToken: () => {
      removed = true;
      return Promise.resolve({ status: 'removed' });
    },
  };
}

const removing = removingStore();

async function openRemoval(canvasElement: HTMLElement): Promise<{
  github: HTMLElement;
  remove: HTMLElement;
  dialog: HTMLElement;
}> {
  const github = await tokenBlock(canvasElement);
  const remove = within(github).getByRole('button', { name: 'Remove token' });
  await waitFor(async () => {
    await expect(remove).toBeEnabled();
  });
  await userEvent.click(remove);
  const dialog = await within(canvasElement).findByRole('dialog', {
    name: 'Remove the default token of github.com?',
  });
  return { github, remove, dialog };
}

export const RemoveDialog: Story = {
  name: 'Default tokens: the remove dialog counts the projects again',
  args: {
    loadDefaultTokens: removing.loadDefaultTokens,
    removeDefaultToken: fn(removing.removeDefaultToken),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const { github, remove, dialog } = await openRemoval(canvasElement);
    await expect(
      await within(dialog).findByText(
        '3 projects without their own token stop updating.',
      ),
    ).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(args.removeDefaultToken).not.toHaveBeenCalled();
    await userEvent.click(remove);
    const again = await canvas.findByRole('dialog');
    const reloads = mocked(args.loadProjects).mock.calls.length;
    await userEvent.click(
      within(again).getByRole('button', { name: 'Remove token' }),
    );
    await waitFor(async () => {
      await expect(canvas.queryByRole('dialog')).toBeNull();
    });
    await expect(args.removeDefaultToken).toHaveBeenCalledWith('github.com');
    await expect(stateLines(canvasElement)[0]).toBe('No token');
    await expect(within(github).getByLabelText('Token')).toHaveFocus();
    await expect(args.onTokensChanged).toHaveBeenCalledTimes(1);
    await waitFor(async () => {
      await expect(mocked(args.loadProjects).mock.calls.length).toBeGreaterThan(
        reloads,
      );
    });
  },
};
