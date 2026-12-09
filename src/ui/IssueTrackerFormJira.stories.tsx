import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { IssueTrackerForm } from './IssueTrackerForm.tsx';
import type { LoadTrackerOptions } from './project-tracker-api.ts';
import {
  gitHostTracker,
  jiraFactory,
  jiraOptionsOf,
  jiraTracker,
  optionsLoaderOf,
  optionsOf,
} from './project-tracker-fixtures.ts';
import {
  CHECKING_JIRA,
  CONFIRM_TITLE,
  JIRA_BAD_TOKEN,
  editedTracker,
  jiraTrackerFromBody,
  pendingTrackerSave,
  refusedWith,
  savedAs,
} from './tracker-form-fixtures.ts';
import { jiraConnection, someConnections } from './trackers-fixtures.ts';

const connections = [...someConnections, jiraConnection];

function byConnection(): LoadTrackerOptions {
  return (_project, connection) =>
    Promise.resolve(connection === 4 ? jiraOptionsOf() : optionsOf());
}

const meta = {
  component: IssueTrackerForm,
  args: {
    project: { id: 1, name: 'Billing' },
    tracker: jiraTracker({ team: 'ABC', label: 'agent' }),
    connections,
    loadTrackerOptions: fn(byConnection()),
    saveProjectTracker: fn(savedAs(jiraTrackerFromBody)),
    onSaved: fn(),
    onCancel: fn(),
    onChanged: fn(),
  },
} satisfies Meta<typeof IssueTrackerForm>;

export default meta;

type Story = StoryObj<typeof meta>;

const SAVE = { name: 'Save' };
const NOT_JIRA = 'docs/agents/factory.yml does not set tracker.kind to jira.';

async function expectJiraFields(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await expect(canvas.getByLabelText('Jira project')).toBeVisible();
  await expect(canvas.queryByLabelText('Team')).toBeNull();
  await expect(canvas.queryByLabelText('Linear project')).toBeNull();
  await expect(canvas.queryByLabelText('Own API key')).toBeNull();
  await expect(canvas.queryByLabelText("Remove the project's key")).toBeNull();
}

export const FromGitHost: Story = {
  name: 'From the git host: the Jira connection chosen first by factory.kind',
  args: {
    tracker: gitHostTracker({ ...jiraFactory, team: 'ops', label: 'agent' }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('Connection')).toHaveTextContent(
      'Jira desk · Jira',
    );
    await expectJiraFields(canvasElement);
    await expect(args.loadTrackerOptions).toHaveBeenCalledWith(1, 4, 'OPS');
    const label = canvas.getByLabelText('Label');
    await waitFor(() => expect(label).toHaveTextContent('agent'));
    await expect(canvas.getByLabelText('Jira project')).toHaveTextContent(
      'OPS · Operations',
    );
    await expect(
      await optionTexts(canvas.getByLabelText('Connection')),
    ).toEqual(['acme · Linear', 'Support desk · Linear', 'Jira desk · Jira']);
  },
};

export const FromEdit: Story = {
  name: 'From « Edit » on a Jira tracker: pick a project and a label, save',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expectJiraFields(canvasElement);
    const project = canvas.getByLabelText('Jira project');
    await waitFor(() => expect(project).toBeEnabled());
    await expect(await optionTexts(project)).toEqual([
      'Connection default (ABC)',
      'ABC · Alpha',
      'OPS · Operations',
    ]);
    await expect(await optionTexts(canvas.getByLabelText('Label'))).toEqual([
      'Any',
      'agent',
      'backend',
    ]);
    await chooseOption(project, 'OPS · Operations');
    const label = canvas.getByLabelText('Label');
    await waitFor(() => expect(label).toBeEnabled());
    await chooseOption(label, 'backend');
    await userEvent.click(canvas.getByRole('button', SAVE));
    const dialog = within(
      await canvas.findByRole('dialog', { name: CONFIRM_TITLE }),
    );
    await expect(
      dialog.getByText(
        "The project's collected tickets will be read again from Jira. Collected issues of the old tracker are removed from FactoryDeck.",
      ),
    ).toBeVisible();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Save and read again' }),
    );
    await waitFor(() => expect(args.onSaved).toHaveBeenCalled());
    await expect(args.saveProjectTracker).toHaveBeenCalledWith(1, {
      connection: 4,
      team: 'OPS',
      project: null,
      label: 'backend',
    });
  },
};

export const SwitchKinds: Story = {
  name: 'Switching from a Linear connection to a Jira one and back',
  args: { tracker: editedTracker },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await userEvent.type(canvas.getByLabelText('Own API key'), 'lin_api_new');
    await userEvent.click(canvas.getByLabelText("Remove the project's key"));
    await chooseOption(canvas.getByLabelText('Connection'), 'Jira desk · Jira');
    await expectJiraFields(canvasElement);
    await expect(canvas.getByLabelText('Jira project')).toHaveTextContent(
      'Connection default (ABC)',
    );
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('Any');
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenLastCalledWith(1, 4, 'ABC'),
    );
    await chooseOption(canvas.getByLabelText('Connection'), 'acme · Linear');
    await expect(canvas.getByLabelText('Team')).toBeVisible();
    await expect(canvas.getByLabelText('Linear project')).toHaveTextContent(
      'Any',
    );
    await expect(canvas.getByLabelText('Own API key')).toHaveValue('');
    await expect(
      canvas.getByLabelText("Remove the project's key"),
    ).not.toBeChecked();
  },
};

export const MissingStatus: Story = {
  name: 'A missing Jira status: Save is disabled',
  args: {
    tracker: jiraTracker({
      factory: {
        ...jiraFactory,
        done: 'Shipped',
        states: { ...jiraFactory.states, blocked: 'On hold' },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        'Add these statuses to the Jira project ABC, or change issues.labels in docs/agents/factory.yml.',
      ),
    ).toBeVisible();
    await expect(canvas.getByText('Ready → To Do')).toHaveTextContent(
      'Ready → To Do · In ABC',
    );
    await expect(canvas.getByText('Blocked → On hold')).toHaveTextContent(
      'Missing in ABC',
    );
    await expect(canvas.getByText('Done → Shipped')).toHaveTextContent(
      'Missing in ABC',
    );
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
  },
};

export const NotJira: Story = {
  name: 'factory.yml not set to Jira: Save is disabled',
  args: {
    tracker: jiraTracker({ factory: { ...jiraFactory, kind: 'linear' } }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(NOT_JIRA)).toBeVisible();
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
  },
};

export const OptionsFailed: Story = {
  name: 'After a failed options call: Connection and Jira project enabled, Label disabled',
  args: {
    tracker: jiraTracker({ team: 'OPS', effectiveTeam: 'OPS' }),
    loadTrackerOptions: fn(
      optionsLoaderOf({ status: 'failed', message: JIRA_BAD_TOKEN }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(JIRA_BAD_TOKEN)).toBeVisible();
    await expect(canvas.getByLabelText('Connection')).toBeEnabled();
    await expect(canvas.getByLabelText('Jira project')).toBeEnabled();
    await expect(canvas.getByLabelText('Label')).toBeDisabled();
    await expect(canvas.getByRole('button', SAVE)).toBeDisabled();
    await chooseOption(
      canvas.getByLabelText('Jira project'),
      'Connection default (ABC)',
    );
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenLastCalledWith(1, 4, 'ABC'),
    );
    await expect(args.loadTrackerOptions).toHaveBeenCalledTimes(2);
  },
};

export const ConfirmFromOwnKey: Story = {
  name: 'The confirmation from a Linear tracker with its own key to a Jira one',
  args: {
    tracker: { ...editedTracker, factory: jiraFactory },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseOption(canvas.getByLabelText('Connection'), 'Jira desk · Jira');
    await waitFor(() => expect(canvas.getByRole('button', SAVE)).toBeEnabled());
    await userEvent.click(canvas.getByRole('button', SAVE));
    const dialog = within(
      await canvas.findByRole('dialog', { name: CONFIRM_TITLE }),
    );
    await expect(
      dialog.getByText(
        "The project's collected tickets will be read again from Jira. Collected issues of the old tracker are removed from FactoryDeck. The project's own Linear key is removed.",
      ),
    ).toBeVisible();
  },
};

export const Saving: Story = {
  name: 'Saving: « Checking with Jira… »',
  args: { saveProjectTracker: fn(pendingTrackerSave()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', SAVE)).toBeEnabled());
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(
      await canvas.findByRole('button', { name: CHECKING_JIRA }),
    ).toBeDisabled();
    await expect(canvas.getByLabelText('Jira project')).toBeDisabled();
    await expect(args.saveProjectTracker).toHaveBeenCalledWith(1, {
      connection: 4,
      team: 'ABC',
      project: null,
      label: 'agent',
    });
  },
};

export const BadToken: Story = {
  name: 'The check refuses the email and token (BAD_TOKEN)',
  args: {
    saveProjectTracker: fn(
      refusedWith({ status: 'failed', message: JIRA_BAD_TOKEN, missing: [] }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', SAVE)).toBeEnabled());
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(await canvas.findByText(JIRA_BAD_TOKEN)).toBeVisible();
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('agent');
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const ProjectRefused: Story = {
  name: 'A 400 on project, a field Jira has not, shows above the buttons',
  args: {
    saveProjectTracker: fn(
      refusedWith({
        status: 'invalid',
        field: 'project',
        message: 'Jira trackers have no project filter',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('button', SAVE)).toBeEnabled());
    await userEvent.click(canvas.getByRole('button', SAVE));
    await expect(
      await canvas.findByText('Jira trackers have no project filter'),
    ).toBeVisible();
    await expect(canvas.getByRole('button', SAVE)).toBeEnabled();
  },
};
