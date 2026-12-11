import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import type { LoadMe, MeResult } from './auth-api.ts';
import { factoryLoaderOf, factoryResponse } from './factory-fixtures.ts';
import { aloneManager, teamLoaderOf, teamResponse } from './team-fixtures.ts';
import {
  projectsLoaderOf,
  projectsResponse,
  savingAnswer,
  someProjects,
} from './projects-list-fixtures.ts';
import { PROJECTS_REFUSED } from './projects-view.ts';
import { countsOf, jobsLoaderOf, someJobs } from './jobs-fixtures.ts';
import {
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
  someRunners,
} from './runners-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';

const meta = {
  component: App,
  args: {
    ...loaders,
    loadTeam: teamLoaderOf(teamResponse(aloneManager)),
    loadProjects: projectsLoaderOf(projectsResponse(someProjects)),
    loadJobs: jobsLoaderOf(countsOf(someJobs)),
    loadRunners: runnersLoaderOf(runnersResponse(someRunners)),
    removeRunner: removeAnswer({ status: 'removed' }),
  },
  decorators: [
    (Story, { parameters }) =>
      memoryDataRouter(
        typeof parameters['path'] === 'string' ? parameters['path'] : '/',
        [{ path: '*', element: <Story /> }],
      ),
  ],
} satisfies Meta<typeof App>;

export default meta;

type Story = StoryObj<typeof meta>;

function meAs(role: 'manager' | 'dev'): LoadMe {
  return () =>
    Promise.resolve({
      status: 'account',
      account: { id: 1, email: 'ada@example.test', name: 'Ada', role },
    });
}

function meAnswering(result: MeResult): LoadMe {
  return () => Promise.resolve(result);
}

const never: LoadMe = () => new Promise<MeResult>(() => undefined);

function linkNames(canvasElement: HTMLElement): string[] {
  const navigation = within(canvasElement).getByRole('navigation');
  return within(navigation)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

export const ManagerSeesTheTeamLink: Story = {
  name: 'Manager: Team follows Runners and opens /team',
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Team' });
    await expect(link).toHaveAttribute('href', '/team');
    const names = linkNames(canvasElement).filter((name) =>
      ['Sessions', 'Runners', 'Team'].includes(name),
    );
    await expect(names).toEqual(['Sessions', 'Runners', 'Team']);
  },
};

export const NoTeamLinkWhileMeLoads: Story = {
  args: { loadMe: never },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await expect(canvas.queryByRole('link', { name: 'Team' })).toBeNull();
  },
};

export const NoTeamLinkForADev: Story = {
  args: { loadMe: meAs('dev') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await new Promise((done) => setTimeout(done, 0));
    await expect(canvas.queryByRole('link', { name: 'Team' })).toBeNull();
  },
};

export const NoTeamLinkWhenMeFails: Story = {
  name: 'me answers 401 or 503: no Team link',
  args: { loadMe: meAnswering({ status: 'signed-out' }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await new Promise((done) => setTimeout(done, 0));
    await expect(canvas.queryByRole('link', { name: 'Team' })).toBeNull();
  },
};

export const TeamPageForAManager: Story = {
  parameters: { path: '/team' },
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Team' });
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: 'Team' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  },
};

export const ManagerSeesTheProjectsLink: Story = {
  name: 'Manager: Projects follows Team and opens /projects',
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Projects' });
    await expect(link).toHaveAttribute('href', '/projects');
    await expect(linkNames(canvasElement).slice(-6)).toEqual([
      'Sessions',
      'Jobs',
      'Runners',
      'Team',
      'Projects',
      'Issue trackers',
    ]);
  },
};

export const ProjectSettingsForAManager: Story = {
  name: 'Manager: Projects stays current on a project settings page',
  parameters: { path: '/projects/atlas' },
  args: {
    loadMe: meAs('manager'),
    saveProject: savingAnswer({ status: 'missing' }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { level: 2, name: 'General' });
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: 'Projects' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  },
};

export const NoProjectsLinkForADev: Story = {
  args: { loadMe: meAs('dev') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await new Promise((done) => setTimeout(done, 0));
    await expect(canvas.queryByRole('link', { name: 'Projects' })).toBeNull();
  },
};

export const NoProjectsLinkWhileMeLoads: Story = {
  args: { loadMe: never },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Sessions' });
    await expect(canvas.queryByRole('link', { name: 'Projects' })).toBeNull();
  },
};

export const ProjectsPageForAManager: Story = {
  parameters: { path: '/projects' },
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Projects' });
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: 'Projects' })).toHaveAttribute(
        'aria-current',
        'page',
      ),
    );
  },
};

export const ProjectsPageForADev: Story = {
  parameters: { path: '/projects' },
  args: {
    loadMe: meAs('dev'),
    loadProjects: projectsLoaderOf({ status: 'refused', refreshSeconds: 10 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(PROJECTS_REFUSED)).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Projects' })).toBeNull();
  },
};

export const RunnersLinkForADev: Story = {
  name: 'Dev: Runners follows Jobs, opens /runners without Remove',
  args: { loadMe: meAs('dev') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Runners' });
    await expect(link.querySelector('[data-icon="runners"]')).not.toBeNull();
    const names = linkNames(canvasElement);
    await expect(names.indexOf('Runners')).toBe(names.indexOf('Jobs') + 1);
    await userEvent.click(link);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const RunnersPageForAManager: Story = {
  parameters: { path: '/runners' },
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(
      await canvas.findByRole('button', { name: 'Remove old-box' }),
    ).toBeVisible();
  },
};

export const RunnersPageUnderTheWelcomeScreen: Story = {
  parameters: { path: '/runners' },
  args: {
    loadMe: meAs('dev'),
    loadFactory: factoryLoaderOf(factoryResponse(false)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('list', { name: 'Runners' });
    await expect(canvas.queryByText('No project yet')).toBeNull();
  },
};

export const JobsLinkForADev: Story = {
  name: 'Dev: Jobs follows Sessions, comes before Runners and opens /jobs',
  parameters: { path: '/sessions?project=atlas&period=30d' },
  args: { loadMe: meAs('dev') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: 'Jobs' });
    await expect(link.querySelector('[data-icon="jobs"]')).not.toBeNull();
    await expect(link).toHaveAttribute('href', '/jobs?project=atlas');
    const names = linkNames(canvasElement);
    await expect(names.indexOf('Jobs')).toBe(names.indexOf('Sessions') + 1);
    await expect(names.indexOf('Runners')).toBe(names.indexOf('Jobs') + 1);
    await userEvent.click(link);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    await expect(link).toHaveAttribute('aria-current', 'page');
  },
};

export const JobsLinkForAManager: Story = {
  name: 'Manager: Sessions, Jobs, Runners, Team, Projects, Issue trackers',
  args: { loadMe: meAs('manager') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Projects' });
    await expect(linkNames(canvasElement).slice(-6)).toEqual([
      'Sessions',
      'Jobs',
      'Runners',
      'Team',
      'Projects',
      'Issue trackers',
    ]);
  },
};

export const JobsPageUnderTheWelcomeScreen: Story = {
  parameters: { path: '/jobs' },
  args: {
    loadMe: meAs('dev'),
    loadFactory: factoryLoaderOf(factoryResponse(false)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('table', { name: 'Queued jobs' });
    await expect(canvas.queryByText('No project yet')).toBeNull();
  },
};
