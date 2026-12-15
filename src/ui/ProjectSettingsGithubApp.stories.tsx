import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  githubWithToken,
  savedToken,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import type { RemoveToken } from './git-host-token-api.ts';
import type {
  ListedProject,
  LoadProjects,
  ProjectsView,
} from './projects-api.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { storyGate } from './story-gate.ts';
import { memoryDataRouter } from './story-router.ts';

const ownToken: ListedProject = { ...githubWithToken, tokenSource: 'project' };

const throughApp: ListedProject = {
  ...githubWithToken,
  tokenSet: false,
  tokenSetAt: null,
  tokenSetBy: null,
  tokenSource: 'app',
};

function listOf(project: ListedProject): ProjectsView {
  return {
    status: 'ok',
    refreshSeconds: 3600,
    secretKey: true,
    projects: [project],
    pendingRemotes: [],
    noRemote: null,
    defaultTokens: { 'github.com': true, 'gitlab.com': false },
    githubApp: true,
  };
}

const listedThroughApp: LoadProjects = () =>
  Promise.resolve(listOf(throughApp));

const removedToken: RemoveToken = () => Promise.resolve({ status: 'removed' });

const meta = {
  component: ProjectSettingsPage,
  args: {
    loadProjects: listedThroughApp,
    saveProject: pendingSave(),
    saveToken: tokenSaverOf(savedToken),
    removeToken: removedToken,
  },
  decorators: [
    (Story) =>
      memoryDataRouter(
        '/projects/billing-service/integrations?project=billing-service',
        [
          { path: '/projects/:slug/*', element: <Story /> },
          { path: '/projects', element: <p>Project list</p> },
        ],
      ),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function stateLine(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-git-host-state');
}

export const UsesTheApp: Story = {
  name: 'Git host: Uses the GitHub App, linked with the selected project',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'GitHub App' });
    await expect(link).toHaveAttribute(
      'href',
      '/projects?project=billing-service#github-app',
    );
    await expect(stateLine(canvasElement)).toHaveTextContent(
      /^Uses the GitHub App$/,
    );
    await expect(
      canvas.getByRole('button', { name: 'Remove token' }),
    ).toBeDisabled();
  },
};

const removalGate = storyGate();

function removalStore(): {
  loadProjects: LoadProjects;
  removeToken: RemoveToken;
  reset: () => void;
} {
  let removed = false;
  return {
    loadProjects: async () => {
      if (removed) await removalGate.passed();
      return listOf(removed ? throughApp : ownToken);
    },
    removeToken: () => {
      removed = true;
      return Promise.resolve({ status: 'removed' });
    },
    reset: () => {
      removed = false;
      removalGate.close();
    },
  };
}

const removal = removalStore();

export const RemoveWithApp: Story = {
  name: 'Git host: removing its own token while an app is stored',
  beforeEach: () => {
    removal.reset();
  },
  args: {
    loadProjects: removal.loadProjects,
    removeToken: removal.removeToken,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const remove = await canvas.findByRole('button', { name: 'Remove token' });
    await waitFor(async () => {
      await expect(remove).toBeEnabled();
    });
    await userEvent.click(remove);
    const dialog = await canvas.findByRole('dialog', {
      name: 'Remove the git host token of Billing?',
    });
    await expect(
      within(dialog).getByText(
        'It then uses the GitHub App if it is installed on this repository, else the default token of github.com.',
      ),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Remove token' }),
    );
    await waitFor(async () => {
      await expect(canvas.queryByRole('dialog')).toBeNull();
    });
    await expect(stateLine(canvasElement)).toHaveTextContent(/^Token set on/);
    await expect(
      canvas.getByRole('button', { name: 'Remove token' }),
    ).toBeDisabled();
    removalGate.open();
    await waitFor(async () => {
      await expect(stateLine(canvasElement)).toHaveTextContent(
        /^Uses the GitHub App$/,
      );
    });
  },
};
