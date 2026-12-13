import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  defaultRemoverOf,
  defaultSaverOf,
  defaultTokensLoaderOf,
  defaultTokensView,
  githubNone,
  githubSaved,
  gitlabNone,
} from './default-tokens-fixtures.ts';
import {
  READY_MANIFEST,
  appLoaderOf,
  appRead,
  forgettingStore,
  someApp,
  starterOf,
} from './github-app-fixtures.ts';
import type { ListedProject } from './projects-api.ts';
import { projectsResponse, someProjects } from './projects-list-fixtures.ts';
import { ProjectsPage } from './ProjectsPage.tsx';
import { memoryDataRouter } from './story-router.ts';

const sourced: ListedProject[] = someProjects.map((project) => ({
  ...project,
  tokenSource: project.tokenSet
    ? 'project'
    : project.slug === 'website'
      ? 'app'
      : null,
}));

function Address(): ReactElement {
  const { pathname, search, hash } = useLocation();
  return <output aria-label="Address">{`${pathname}${search}${hash}`}</output>;
}

function routerAt(entry: string) {
  return (Story: () => ReactElement) =>
    memoryDataRouter(entry, [
      {
        path: '/projects',
        element: (
          <>
            <Address />
            <Story />
          </>
        ),
      },
    ]);
}

const meta = {
  component: ProjectsPage,
  args: {
    loadProjects: fn(() =>
      Promise.resolve({ ...projectsResponse(sourced), githubApp: true }),
    ),
    loadDefaultTokens: defaultTokensLoaderOf(
      defaultTokensView([githubNone, gitlabNone]),
    ),
    saveDefaultToken: defaultSaverOf({ status: 'saved', token: githubSaved }),
    removeDefaultToken: defaultRemoverOf({ status: 'removed' }),
    loadGithubApp: appLoaderOf(appRead(someApp)),
    startGithubApp: starterOf(READY_MANIFEST),
    forgetGithubApp: fn(),
    submitManifest: fn(),
    onTokensChanged: fn(),
  },
} satisfies Meta<typeof ProjectsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AppSection: Story = {
  name: 'GitHub App: between Default tokens and Remotes not added yet',
  decorators: [routerAt('/projects')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const app = await canvas.findByRole('heading', {
      level: 2,
      name: 'GitHub App',
    });
    const headings = [
      ...canvasElement.querySelectorAll('h2.fd-card-heading'),
    ].map((heading) => heading.textContent);
    await expect(headings.indexOf('GitHub App')).toBe(
      headings.indexOf('Default tokens') + 1,
    );
    await expect(app.closest('#github-app')).not.toBeNull();
    await expect(
      canvas.getByText(
        'Used by every project on that host that has no token of its own and no GitHub App.',
      ),
    ).toBeVisible();
  },
};

export const AppProjectCell: Story = {
  name: 'Projects table: a project read through the app',
  decorators: [routerAt('/projects')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (await canvas.findByRole('link', { name: 'Website' })).closest(
      'tr',
    );
    await expect(row).toHaveTextContent('GitHub · GitHub App');
  },
};

export const BackFromGithub: Story = {
  name: 'Back from GitHub: the line shows, the address loses githubApp',
  decorators: [
    routerAt('/projects?project=billing-service&githubApp=created#github-app'),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'GitHub App created. Install it on the repositories FactoryDeck should use.',
      ),
    ).toBeVisible();
    await waitFor(async () => {
      await expect(canvas.getByLabelText('Address')).toHaveTextContent(
        /^\/projects\?project=billing-service#github-app$/,
      );
    });
    await expect(document.activeElement).toBe(document.body);
  },
};

const forgetting = forgettingStore();

export const ForgetReloads: Story = {
  name: 'Forget: the projects list reloads and the banner is read again',
  decorators: [routerAt('/projects')],
  beforeEach: () => {
    forgetting.reset();
  },
  args: {
    loadGithubApp: forgetting.loadGithubApp,
    forgetGithubApp: fn(forgetting.forgetGithubApp),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Forget app' }),
    );
    const dialog = await canvas.findByRole('dialog');
    const before = args.loadProjects.mock.calls.length;
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Forget app' }),
    );
    await waitFor(async () => {
      await expect(args.onTokensChanged).toHaveBeenCalledTimes(1);
    });
    await waitFor(async () => {
      await expect(args.loadProjects.mock.calls.length).toBeGreaterThan(before);
    });
  },
};

export const BackWithOtherValue: Story = {
  name: 'Back from GitHub: another value shows nothing, the address is cleaned',
  decorators: [routerAt('/projects?githubApp=other#github-app')],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: 'GitHub App' });
    await waitFor(async () => {
      await expect(canvas.getByLabelText('Address')).toHaveTextContent(
        /^\/projects#github-app$/,
      );
    });
    await expect(
      canvasElement.querySelector('.fd-github-app-return .fd-answer'),
    ).toBeNull();
  },
};
