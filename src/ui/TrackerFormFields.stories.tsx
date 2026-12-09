import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { chooseOption, optionTexts } from './components/select-test.ts';
import { IssueTrackerForm } from './IssueTrackerForm.tsx';
import type { LoadTrackerOptions } from './project-tracker-api.ts';
import { optionsLoaderOf, optionsOf } from './project-tracker-fixtures.ts';
import {
  editedTracker,
  savedAs,
  trackerFromBody,
} from './tracker-form-fixtures.ts';
import { someConnections } from './trackers-fixtures.ts';

const meta = {
  title: 'TrackerFormFields',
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

async function ready(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
  return canvas;
}

export const FromEdit: Story = {
  name: 'From « Edit »: a project, a label and an own key',
  play: async ({ canvasElement, args }) => {
    const canvas = await ready(canvasElement);
    await expect(canvas.getByLabelText('Connection')).toHaveTextContent(
      'acme · Linear',
    );
    await expect(canvas.getByLabelText('Team')).toHaveTextContent(
      'ENG · Engineering',
    );
    await expect(canvas.getByLabelText('Linear project')).toHaveTextContent(
      'Web app',
    );
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('agent');
    await expect(await optionTexts(canvas.getByLabelText('Team'))).toEqual([
      'Connection default (ENG)',
      'ENG · Engineering',
      'OPS · Operations',
    ]);
    const key = canvas.getByLabelText('Own API key');
    await expect(key).toHaveAttribute('type', 'password');
    await expect(key).toHaveAttribute('autocomplete', 'new-password');
    await expect(key).toHaveValue('');
    await expect(key).toHaveAccessibleDescription(
      "Leave empty to keep the project's key",
    );
    await userEvent.type(key, 'lin_api_new');
    await expect(args.onChanged).toHaveBeenLastCalledWith(true);
    await userEvent.click(canvas.getByLabelText("Remove the project's key"));
    await expect(key).toBeDisabled();
    await expect(key).toHaveValue('');
  },
};

export const ChangeConnection: Story = {
  name: 'Changing the connection resets the team, the project and the label',
  play: async ({ canvasElement, args }) => {
    const canvas = await ready(canvasElement);
    await chooseOption(
      canvas.getByLabelText('Connection'),
      'Support desk · Linear',
    );
    await expect(canvas.getByLabelText('Team')).toHaveTextContent(
      'Connection default (OPS)',
    );
    await expect(canvas.getByLabelText('Linear project')).toHaveTextContent(
      'Any',
    );
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('Any');
    await waitFor(() =>
      expect(args.loadTrackerOptions).toHaveBeenLastCalledWith(1, 1, 'OPS'),
    );
  },
};

const fewerLabels: LoadTrackerOptions = (_id, _connection, team) =>
  Promise.resolve(
    team === 'OPS' ? optionsOf({ labels: [{ name: 'backend' }] }) : optionsOf(),
  );

export const ChangeTeam: Story = {
  name: 'Changing the team resets the project, and the label the team lacks',
  args: { loadTrackerOptions: fn(fewerLabels) },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    await chooseOption(canvas.getByLabelText('Label'), 'backend');
    await chooseOption(canvas.getByLabelText('Team'), 'OPS · Operations');
    await expect(canvas.getByLabelText('Linear project')).toHaveTextContent(
      'Any',
    );
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await expect(canvas.getByLabelText('Label')).toHaveTextContent('backend');
    await chooseOption(canvas.getByLabelText('Label'), 'Any');
    await chooseOption(canvas.getByLabelText('Team'), 'ENG · Engineering');
    await waitFor(() => expect(canvas.getByLabelText('Label')).toBeEnabled());
    await chooseOption(canvas.getByLabelText('Label'), 'agent');
    await chooseOption(canvas.getByLabelText('Team'), 'OPS · Operations');
    await waitFor(() =>
      expect(canvas.getByLabelText('Label')).toHaveTextContent('Any'),
    );
  },
};
