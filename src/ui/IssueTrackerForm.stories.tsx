import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { IssueTrackerForm } from './IssueTrackerForm.tsx';
import {
  gitHostTracker,
  linearFactory,
  linearTracker,
  noCompleted,
  optionsLoaderOf,
  optionsOf,
} from './project-tracker-fixtures.ts';
import { storyGate } from './story-gate.ts';
import {
  BAD_TOKEN,
  CHECKING,
  JOBS_RUNNING,
  editedTracker,
  heldOptions,
  pendingTrackerSave,
  refusedWith,
  savedAs,
  trackerFromBody,
} from './tracker-form-fixtures.ts';
import { someConnections } from './trackers-fixtures.ts';

const meta = {
  component: IssueTrackerForm,
  args: {
    project: { id: 1, name: 'Billing' },
    tracker: editedTracker,
    connections: someConnections,
    loadTrackerOptions: fn(optionsLoaderOf()),
    saveProjectTracker: fn(savedAs(trackerFromBody)),
    onSaved: fn(),
    onCancel: fn(),
    onChanged: fn(),
  },
} satisfies Meta<typeof IssueTrackerForm>;

export default meta;

type Story = StoryObj<typeof meta>;

const SAVE = { name: 'Save' };

const loading = storyGate();

export const OptionsLoading: Story = {
  name: 'Options loading: the selects wait, disabled',
  args: { loadTrackerOptions: fn(heldOptions(loading)) },
  beforeEach: () => {
    loading.close();
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Connection')).toHaveFocus();
    await expect(canvas.getByLabelText('Connection')).toBeEnabled();
    await expect(canvas.getByLabelText('Team')).toBeDisabled();
    await expect(canvas.getByLabelText('Linear project')).toBeDisabled();
    await expect(canvas.getByLabelText('Label')).toBeDisabled();
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
    await expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 2, 'ENG');
    loading.open();
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
  },
};

export const OptionsFailing: Story = {
  name: 'Options failing: the message shows, changing the connection tries again',
  args: {
    loadTrackerOptions: fn(
      optionsLoaderOf({ status: 'failed', message: BAD_TOKEN }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(BAD_TOKEN)).toBeVisible();
    await expect(canvas.getByLabelText('Linear project')).toBeDisabled();
    await expect(canvas.getByLabelText('Label')).toBeDisabled();
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
    await chooseOption(
      canvas.getByLabelText('Connection'),
      'Support desk · Linear',
    );
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenLastCalledWith(1, 1, 'OPS'),
    );
  },
};

export const StoredProjectNotFound: Story = {
  name: 'A stored project Linear no longer has: (not found) after Any',
  args: {
    tracker: linearTracker({
      project: { id: 'project-old', name: 'Old site' },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const project = canvas.getByLabelText('Linear project');
    await waitFor(() => expect(project).toBeEnabled());
    await expect(project).toHaveTextContent('Old site (not found)');
    await expect(await optionTexts(project)).toEqual([
      'Any',
      'Old site (not found)',
      'API',
      'Web app',
    ]);
  },
};

export const MissingStatuses: Story = {
  name: 'Missing statuses, Done among them: Save is disabled',
  args: {
    tracker: linearTracker({
      factory: {
        ...linearFactory,
        done: 'Shipped',
        states: { ...linearFactory.states, blocked: 'On hold' },
      },
    }),
    loadTrackerOptions: fn(optionsLoaderOf(optionsOf({ states: noCompleted }))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'Add these statuses to the Linear team ENG, or change issues.labels in docs/agents/factory.yml.',
      ),
    ).toBeVisible();
    await expect(canvas.getByText('Ready → Todo')).toHaveTextContent(
      'Ready → Todo · In ENG',
    );
    await expect(canvas.getByText('Blocked → On hold')).toHaveTextContent(
      'Missing in ENG',
    );
    await expect(canvas.getByText('Done → Shipped')).toHaveTextContent(
      'Missing in ENG',
    );
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
  },
};

export const NotLinear: Story = {
  name: 'factory.yml not set to Linear: Save is disabled',
  args: {
    tracker: gitHostTracker({ ...linearFactory, kind: null }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'docs/agents/factory.yml does not set tracker.kind to linear.',
      ),
    ).toBeVisible();
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
  },
};

export const TeamMismatch: Story = {
  name: 'Team mismatch: choosing another team than factory.yml disables Save',
  args: {
    tracker: linearTracker({ factory: { ...linearFactory, team: 'ENG' } }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const team = canvas.getByLabelText('Team');
    await waitFor(() => expect(team).toBeEnabled());
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
    await chooseOption(team, 'OPS · Operations');
    await expect(
      await canvas.findByText(
        'docs/agents/factory.yml sets tracker.team to ENG, not OPS.',
      ),
    ).toBeVisible();
    await expect(args.loadTrackerOptions).toHaveBeenLastCalledWith(1, 2, 'OPS');
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
  },
};

async function saveKey(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByRole('button', SAVE)).toBeEnabled());
  await userEvent.type(canvas.getByLabelText('Own API key'), 'lin_api_new');
  await userEvent.click(canvas.getByRole('button', SAVE));
}

export const Saving: Story = {
  name: 'Saving: « Checking with Linear… », the fields read-only',
  args: { saveProjectTracker: fn(pendingTrackerSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await saveKey(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: CHECKING }),
    ).toBeDisabled();
    await expect(canvas.getByLabelText('Connection')).toBeDisabled();
    await expect(canvas.getByLabelText('Label')).toBeDisabled();
    await expect(canvas.getByLabelText('Own API key')).toHaveAttribute(
      'readonly',
    );
    await expect(
      canvas.getByLabelText("Remove the project's key"),
    ).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await expect(args.saveProjectTracker).toHaveBeenCalledWith(1, {
      connection: 2,
      team: 'ENG',
      project: 'project-web',
      label: 'agent',
      token: 'lin_api_new',
    });
  },
};

export const BadToken: Story = {
  name: 'The check refuses the key (BAD_TOKEN): the form keeps its values',
  args: {
    saveProjectTracker: fn(
      refusedWith({ status: 'failed', message: BAD_TOKEN, missing: [] }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await saveKey(canvasElement);
    await expect(await canvas.findByText(BAD_TOKEN)).toBeVisible();
    await expect(canvas.getByLabelText('Own API key')).toHaveValue(
      'lin_api_new',
    );
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const JobsRunning: Story = {
  name: 'JOBS_RUNNING: the message shows above the buttons',
  args: {
    saveProjectTracker: fn(
      refusedWith({ status: 'failed', message: JOBS_RUNNING, missing: [] }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await saveKey(canvasElement);
    await expect(await canvas.findByText(JOBS_RUNNING)).toBeVisible();
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
  },
};

export const FieldRefused: Story = {
  name: 'A 400 shows under its field, which takes the focus',
  args: {
    saveProjectTracker: fn(
      refusedWith({
        status: 'invalid',
        field: 'token',
        message: 'Token must be at most 512 characters',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await saveKey(canvasElement);
    const key = canvas.getByLabelText('Own API key');
    await waitFor(() => expect(key).toHaveFocus());
    await expect(key).toHaveAccessibleDescription(
      "Leave empty to keep the project's key Token must be at most 512 characters",
    );
  },
};
