import type { Meta, StoryObj } from '@storybook/react-vite';
import { chooseOption } from './components/select-test.ts';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
  SETTINGS_PATH,
  automationAnswer,
  automationServer,
  listOf,
  pendingAutomation,
  withAutomation,
} from './automation-story.ts';
import { pendingSave } from './projects-list-fixtures.ts';
import { ProjectSettingsPage } from './ProjectSettingsPage.tsx';
import { memoryDataRouter } from './story-router.ts';
import { afterRefreshes } from './story-gate.ts';

const NO_RUNNER =
  "No online runner can take this project's jobs now: they wait in the queue.";

const meta = {
  component: ProjectSettingsPage,
  args: {
    ...automationServer(withAutomation({})),
    saveProject: pendingSave(),
  },
  decorators: [
    (Story) =>
      memoryDataRouter(`${SETTINGS_PATH}/automation`, [
        { path: '/projects/:slug/*', element: <Story /> },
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

export const EditAndSave: Story = {
  name: 'Automation: edit, save and see Saved',
  args: (() => {
    const server = automationServer(withAutomation({}));
    return { ...server, saveAutomation: fn(server.saveAutomation) };
  })(),
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Build ready features automatically'),
    );
    await chooseOption(canvas.getByLabelText('Only this milestone'), '2.1');
    await userEvent.type(canvas.getByLabelText('Jobs at once'), '2');
    await userEvent.type(canvas.getByLabelText('Runner labels'), 'Linux, gpu');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(await canvas.findByText('Saved')).toBeVisible();
    await expect(args.saveAutomation).toHaveBeenCalledWith(1, {
      autoBuild: true,
      autoFix: false,
      milestone: '2.1',
      maxRunning: 2,
      runnerLabels: ['Linux', 'gpu'],
      priorityLabels: [],
      model: null,
      effort: null,
    });
    await expect(canvas.getByLabelText('Runner labels')).toHaveValue(
      'gpu, linux',
    );
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
    await userEvent.type(canvas.getByLabelText('Runner labels'), ' x');
    await expect(canvas.queryByText('Saved')).not.toBeInTheDocument();
  },
};

export const ReorderedIsNoChange: Story = {
  name: 'Automation: a reordered or re-cased label list is no change',
  args: automationServer(withAutomation({ runnerLabels: ['gpu', 'linux'] })),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const labels = canvas.getByLabelText('Runner labels');
    await userEvent.clear(labels);
    await userEvent.type(labels, 'LINUX gpu');
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
  },
};

export const Saving: Story = {
  name: 'Automation: Saving… while the request runs, the fields stay enabled',
  args: { saveAutomation: pendingAutomation() },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Fix ready bugs automatically'),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(
      canvas.getByRole('button', { name: 'Saving…' }),
    ).toBeDisabled();
    await expect(canvas.getByLabelText('Runner labels')).toBeEnabled();
  },
};

export const WrongJobs: Story = {
  name: 'Automation: Jobs at once out of range is refused before sending',
  args: { saveAutomation: fn(pendingAutomation()) },
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    const jobs = canvas.getByLabelText('Jobs at once');
    await userEvent.type(jobs, '40');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(jobs).toHaveAccessibleDescription(
      'Default: 3 Jobs at once must be a whole number from 1 to 32',
    );
    await expect(jobs).toHaveFocus();
    await expect(args.saveAutomation).not.toHaveBeenCalled();
  },
};

export const RefusedField: Story = {
  name: 'Automation: a refusal under a field',
  args: {
    saveAutomation: automationAnswer({
      status: 'invalid',
      field: 'runnerLabels',
      message: 'Labels must be at most 20 names of letters, digits, ., _ or -',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const labels = canvas.getByLabelText('Runner labels');
    await userEvent.type(labels, 'gpu!');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await waitFor(() => expect(labels).toHaveFocus());
    await expect(labels).toHaveAccessibleDescription(
      'Jobs of this project only run on runners that have all these labels. Labels must be at most 20 names of letters, digits, ., _ or -',
    );
    await expect(labels).toHaveValue('gpu!');
  },
};

export const Missing: Story = {
  name: 'Automation: a removed project shows under the button',
  args: { saveAutomation: automationAnswer({ status: 'missing' }) },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Build ready features automatically'),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(
      await canvas.findByText('Billing is no longer in FactoryDeck.'),
    ).toBeVisible();
    await expect(
      canvas.getByLabelText('Build ready features automatically'),
    ).toBeChecked();
  },
};

export const Unreachable: Story = {
  name: 'Automation: the database unreachable shows under the button',
  args: {
    saveAutomation: automationAnswer({
      status: 'failed',
      message: 'Database unreachable. Try again in a moment.',
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Fix ready bugs automatically'),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Save automation' }),
    );
    await expect(
      await canvas.findByText('Database unreachable. Try again in a moment.'),
    ).toBeVisible();
  },
};

export const RefreshKeepsEdits: Story = {
  name: 'Automation: the refresh keeps unsaved edits, and the warning follows the saved settings',
  args: {
    loadProjects: fn(
      listOf(
        () =>
          withAutomation({
            waitingFor: {
              agent: 'codex',
              labels: [],
              project: false,
              tracker: null,
            },
          }),
        0.05,
      ),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Build ready features automatically'),
    );
    await userEvent.type(canvas.getByLabelText('Runner labels'), 'gpu');
    await afterRefreshes([args.loadProjects]);
    await expect(
      canvas.getByLabelText('Build ready features automatically'),
    ).toBeChecked();
    await expect(canvas.getByLabelText('Runner labels')).toHaveValue('gpu');
    await expect(canvas.queryByText(NO_RUNNER)).not.toBeInTheDocument();
  },
};

export const RefreshShowsNewValues: Story = {
  name: 'Automation: without edits, the refresh shows the new values',
  args: (() => {
    let calls = 0;
    return {
      loadProjects: listOf(() => {
        calls += 1;
        return withAutomation(calls > 1 ? { maxRunning: 7 } : {});
      }, 0.05),
    };
  })(),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await waitFor(() =>
      expect(canvas.getByLabelText('Jobs at once')).toHaveValue('7'),
    );
  },
};

export const RefreshAfterUndoneEdit: Story = {
  name: 'Automation: an edit undone shows the next refreshed value',
  args: (() => {
    let calls = 0;
    return {
      loadProjects: listOf(() => {
        calls += 1;
        return withAutomation(calls > 3 ? { autoFix: true } : {});
      }, 0.05),
    };
  })(),
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    const fix = canvas.getByLabelText('Fix ready bugs automatically');
    await userEvent.click(fix);
    await userEvent.click(fix);
    await waitFor(() => expect(fix).toBeChecked());
    await expect(
      canvas.getByRole('button', { name: 'Save automation' }),
    ).toBeDisabled();
  },
};

export const LeaveAsks: Story = {
  name: 'Automation: leaving with unsaved changes asks Leave without saving the automation?',
  play: async ({ canvasElement }) => {
    const canvas = await section(canvasElement);
    await userEvent.click(
      canvas.getByLabelText('Fix ready bugs automatically'),
    );
    await userEvent.click(canvas.getByRole('link', { name: '← Projects' }));
    const dialog = within(
      await canvas.findByRole('dialog', {
        name: 'Leave without saving the automation?',
      }),
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Stay' }));
    await expect(
      canvas.getByLabelText('Fix ready bugs automatically'),
    ).toBeChecked();
  },
};
