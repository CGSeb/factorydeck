import type { Meta, StoryObj } from '@storybook/react-vite';
import { optionTexts } from './components/select-test.ts';
import { expect, fn, within } from 'storybook/test';
import {
  SETTINGS_PATH,
  listOf,
  pendingAutomation,
  withAutomation,
} from './automation-story.ts';
import {
  savedToken,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { PROJECTS_REFUSED } from './projects-view.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';

const meta = {
  component: ProjectSettingsPage,
  args: {
    loadProjects: listOf(() => withAutomation({})),
    saveProject: pendingSave(),
    saveToken: fn(tokenSaverOf(savedToken)),
    removeToken: fn(tokenRemoverOf({ status: 'removed' })),
    saveAutomation: fn(pendingAutomation()),
  },
  decorators: [
    (Story) =>
      memoryDataRouter(SETTINGS_PATH, [
        { path: '/projects/:slug', element: <Story /> },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 2, name: 'Automation' });
  return canvas;
}

export const Off: Story = {
  name: 'Automation: off, after Git host',
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(
      canvas.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['General', 'Git host', 'Automation']);
    await expect(
      canvas.getByLabelText('Build ready features automatically'),
    ).not.toBeChecked();
    await expect(
      canvas.getByLabelText('Fix ready bugs automatically'),
    ).not.toBeChecked();
    const milestone = canvas.getByLabelText('Only this milestone');
    await expect(milestone).toHaveTextContent('Any milestone');
    await expect(milestone).toBeEnabled();
    await expect(milestone).toHaveAccessibleDescription(
      'Bugs are fixed whatever their milestone.',
    );
    const jobs = canvas.getByLabelText('Jobs at once');
    await expect(jobs).toHaveValue('');
    await expect(jobs).toHaveAttribute('type', 'text');
    await expect(jobs).toHaveAttribute('inputmode', 'numeric');
    await expect(jobs).toHaveAccessibleDescription('Default: 3');
    await expect(canvas.getByLabelText('Runner labels')).toHaveValue('');
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
    await expect(
      canvas.queryByText(/No online runner can take/),
    ).not.toBeInTheDocument();
  },
};

const PRIORITY_HINT =
  'Highest priority first, separated by commas. Ready issues with one of these labels are queued first, the others after them by title.';

function fieldLabels(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll('form label')].map(
    (label) => label.textContent,
  );
}

export const PriorityLabelsEmpty: Story = {
  name: 'Automation: Priority labels empty, after Only this milestone',
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const labels = fieldLabels(canvasElement);
    await expect(labels.indexOf('Priority labels')).toBe(
      labels.indexOf('Only this milestone') + 1,
    );
    const priority = canvas.getByLabelText('Priority labels');
    await expect(priority).toHaveValue('');
    await expect(priority).toHaveAttribute('type', 'text');
    await expect(priority).toBeEnabled();
    await expect(priority).toHaveAccessibleDescription(PRIORITY_HINT);
  },
};

export const PriorityLabelsFilled: Story = {
  name: 'Automation: Priority labels filled, joined by a comma',
  args: {
    loadProjects: listOf(() =>
      withAutomation({ priorityLabels: ['P0', 'P1', 'P2'] }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(canvas.getByLabelText('Priority labels')).toHaveValue(
      'P0, P1, P2',
    );
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
  },
};

export const OnWithMilestone: Story = {
  name: 'Automation: on with a milestone',
  args: {
    loadProjects: listOf(() =>
      withAutomation({ autoBuild: true, autoFix: true, milestone: '2.1' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(
      canvas.getByLabelText('Build ready features automatically'),
    ).toBeChecked();
    await expect(
      canvas.getByLabelText('Fix ready bugs automatically'),
    ).toBeChecked();
    const milestone = canvas.getByLabelText('Only this milestone');
    await expect(milestone).toHaveAttribute('data-value', '2.1');
    await expect(await optionTexts(milestone)).toEqual([
      'Any milestone',
      '2.1',
      '2.2',
      '2.0 · closed',
    ]);
  },
};

export const MilestoneNotFound: Story = {
  name: 'Automation: a milestone not found',
  args: {
    loadProjects: listOf(() =>
      withAutomation({ autoBuild: true, milestone: 'Spring' }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const milestone = canvas.getByLabelText('Only this milestone');
    await expect(milestone).toHaveTextContent('Spring (not found)');
    await expect(await optionTexts(milestone)).toEqual([
      'Any milestone',
      'Spring (not found)',
      '2.1',
      '2.2',
      '2.0 · closed',
    ]);
  },
};

export const CustomJobs: Story = {
  name: 'Automation: a custom Jobs at once and runner labels',
  args: {
    loadProjects: listOf(() =>
      withAutomation({ maxRunning: 5, runnerLabels: ['gpu', 'linux'] }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(canvas.getByLabelText('Jobs at once')).toHaveValue('5');
    await expect(canvas.getByLabelText('Runner labels')).toHaveValue(
      'gpu, linux',
    );
    await expect(
      canvas.getByLabelText('Runner labels'),
    ).toHaveAccessibleDescription(
      'Jobs of this project only run on runners that have all these labels.',
    );
  },
};

export const DefaultFromFactory: Story = {
  name: 'Automation: the default hint from build.parallel_workers',
  args: { loadProjects: listOf(() => withAutomation({ parallelWorkers: 4 })) },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(
      canvas.getByLabelText('Jobs at once'),
    ).toHaveAccessibleDescription('Default: 4, from build.parallel_workers');
  },
};

export const NoRunner: Story = {
  name: 'Automation: the warning line when no online runner can take the jobs',
  args: {
    loadProjects: listOf(() =>
      withAutomation({
        autoFix: true,
        runnerLabels: ['gpu'],
        waitingFor: {
          agent: null,
          labels: ['gpu'],
          project: false,
          tracker: null,
        },
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await expect(
      canvas.getByText(
        "No online runner can take this project's jobs now: they wait in the queue.",
      ),
    ).toBeVisible();
  },
};

export const DevView: Story = {
  name: "Automation: a dev's view, refused like the rest of the page",
  args: {
    loadProjects: () =>
      Promise.resolve({ status: 'refused', refreshSeconds: 60 }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(PROJECTS_REFUSED)).toBeVisible();
    await expect(
      canvas.queryByRole('heading', { name: 'Automation' }),
    ).not.toBeInTheDocument();
  },
};
