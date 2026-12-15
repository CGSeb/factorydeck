import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  SETTINGS_PATH,
  automationServer,
  withAutomation,
} from './automation-story.ts';
import { chooseOption } from './components/select-test.ts';
import {
  gitHostTracker,
  linearFactory,
  optionsLoaderOf,
  switcherOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import { savedAs, trackerFromBody } from './tracker-form-fixtures.ts';
import {
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';

const tracker = gitHostTracker(linearFactory);

const meta = {
  component: ProjectSettingsPage,
  args: {
    ...automationServer(withAutomation({})),
    saveProject: pendingSave(),
    loadProjectTracker: fn(trackerLoaderOf({ status: 'ok', tracker })),
    loadTrackerOptions: fn(optionsLoaderOf()),
    switchToGitHost: fn(switcherOf({ status: 'saved', tracker })),
    loadTrackers: fn(trackersLoaderOf(trackersResponse(someConnections))),
    saveProjectTracker: fn(savedAs(trackerFromBody)),
  },
  decorators: [
    (Story) =>
      memoryDataRouter(`${SETTINGS_PATH}/integrations`, [
        { path: '/projects/:slug/*', element: <Story /> },
        { path: '/projects', element: <p>Project list</p> },
      ]),
  ],
} satisfies Meta<typeof ProjectSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function openForm(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const button = await canvas.findByRole('button', {
    name: 'Use a tracker connection',
  });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
  return canvas;
}

export const LeavePrompt: Story = {
  name: 'Issue tracker: leaving a changed form asks Leave without saving the issue tracker?',
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement);
    await chooseOption(canvas.getByLabelText('Label'), 'backend');
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the issue tracker?',
      }),
    );
    await expect(
      dialog.getByText('Your changes to the issue tracker are lost.'),
    ).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: 'Stay' }));
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('backend');
  },
};

export const UntouchedLeaves: Story = {
  name: 'Issue tracker: an untouched form leaves without asking',
  play: async ({ canvasElement }) => {
    const canvas = await openForm(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    await expect(await canvas.findByText('Project list')).toBeVisible();
  },
};
