import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { IssueTrackerSection } from './IssueTrackerSection.tsx';
import type { LoadProjectTracker, TrackerLoad } from './project-tracker-api.ts';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  optionsLoaderOf,
  switcherOf,
  trackerLoaderOf,
} from './project-tracker-fixtures.ts';
import { afterRefreshes, heldAfterFirst, storyGate } from './story-gate.ts';
import {
  CONFIRM_TITLE,
  savedAs,
  trackerFromBody,
} from './tracker-form-fixtures.ts';
import {
  someConnections,
  trackersLoaderOf,
  trackersResponse,
} from './trackers-fixtures.ts';

const factory = {
  ...linearFactory,
  team: 'ops',
  project: 'Web app',
  label: 'agent',
};

const fromGitHost: TrackerLoad = {
  status: 'ok',
  tracker: gitHostTracker(factory),
};

const meta = {
  component: IssueTrackerSection,
  args: {
    project: { id: 1, name: 'Billing' },
    gitHost: 'github',
    refreshSeconds: 3600,
    loadProjectTracker: fn(trackerLoaderOf(fromGitHost)),
    loadTrackerOptions: fn(optionsLoaderOf()),
    switchToGitHost: fn(
      switcherOf({ status: 'saved', tracker: gitHostTracker(factory) }),
    ),
    loadTrackers: fn(trackersLoaderOf(trackersResponse(someConnections))),
    saveProjectTracker: fn(savedAs(trackerFromBody)),
    onChanged: fn(),
    onTrackerSaved: fn(),
  },
} satisfies Meta<typeof IssueTrackerSection>;

export default meta;

type Story = StoryObj<typeof meta>;

const USE = { name: 'Use a tracker connection' };

async function openForm(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const button = await canvas.findByRole('button', USE);
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
  return canvas;
}

export const FromGitHostPreset: Story = {
  name: 'From the git host: the form starts from factory.yml',
  play: async ({ canvasElement, args }) => {
    const canvas = await openForm(canvasElement);
    await expect(canvas.getByLabelText('Connection')).toHaveFocus();
    await expect(canvas.getByLabelText('Connection')).toHaveTextContent(
      'acme · Linear',
    );
    await expect(canvas.getByLabelText('Team')).toHaveTextContent(
      'OPS · Operations',
    );
    await expect(canvas.getByLabelText('Linear project')).toHaveTextContent(
      'Web app',
    );
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('agent');
    await expect(
      canvas.getByLabelText('Own API key'),
    ).toHaveAccessibleDescription("Leave empty to use the connection's key");
    await expect(
      canvas.queryByLabelText("Remove the project's key"),
    ).toBeNull();
    await expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 2, 'OPS');
    await expect(args.onChanged).not.toHaveBeenCalledWith(true);
  },
};

export const Confirmation: Story = {
  name: 'The confirmation: Escape returns to the form, then save and read again',
  play: async ({ canvasElement, args }) => {
    const canvas = await openForm(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    let dialog = within(
      await canvas.findByRole('dialog', { name: CONFIRM_TITLE }),
    );
    await expect(
      dialog.getByText(
        "The project's collected tickets will be read again from Linear. Collected issues of the old tracker are removed from FactoryDeck.",
      ),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByLabelText('Team')).toHaveTextContent(
      'OPS · Operations',
    );
    await expect(args.saveProjectTracker).not.toHaveBeenCalled();
    await expect(args.onTrackerSaved).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    dialog = within(await canvas.findByRole('dialog', { name: CONFIRM_TITLE }));
    await userEvent.click(
      dialog.getByRole('button', { name: 'Save and read again' }),
    );
    await expect(await canvas.findByText('acme · Linear · acme')).toBeVisible();
    await expect(args.saveProjectTracker).toHaveBeenCalledWith(1, {
      connection: 2,
      team: 'OPS',
      project: 'project-web',
      label: 'agent',
    });
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: 'Edit' })).toHaveFocus(),
    );
    await expect(canvas.queryByLabelText('Own API key')).toBeNull();
    await expect(args.onTrackerSaved).toHaveBeenCalledTimes(1);
  },
};

export const KeyOnly: Story = {
  name: 'A change of key alone saves without a confirmation',
  args: {
    loadProjectTracker: fn(
      trackerLoaderOf({ status: 'ok', tracker: linearTracker() }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await userEvent.type(canvas.getByLabelText('Own API key'), ' lin_api_x ');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.saveProjectTracker).toHaveBeenCalledWith(1, {
        connection: 2,
        team: null,
        project: null,
        label: null,
        token: 'lin_api_x',
      }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(args.onTrackerSaved).toHaveBeenCalledTimes(1));
  },
};

export const Cancelled: Story = {
  name: '« Cancel » closes the form and gives the focus back',
  play: async ({ canvasElement, args }) => {
    const canvas = await openForm(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(canvas.getByRole('button', USE)).toHaveFocus());
    await expect(args.saveProjectTracker).not.toHaveBeenCalled();
    await expect(
      canvas.getByText('Tickets are the issues of GitHub.'),
    ).toBeVisible();
  },
};

const refresh = storyGate();

export const RefreshKeepsForm: Story = {
  name: "The section's refresh never changes an open form",
  args: {
    refreshSeconds: 0.02,
    loadProjectTracker: fn<LoadProjectTracker>(
      heldAfterFirst(refresh, (call: number, _id: number): TrackerLoad =>
        call === 1
          ? fromGitHost
          : { status: 'ok', tracker: linearTracker({ label: 'backend' }) },
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = await openForm(canvasElement);
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('agent');
    refresh.open();
    await afterRefreshes([args.loadProjectTracker], 2);
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('agent');
    await expect(canvas.getByLabelText('Team')).toHaveTextContent(
      'OPS · Operations',
    );
  },
};
