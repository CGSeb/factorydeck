import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { projectsLoaderOf, saveAnswer } from './runner-projects-fixtures.ts';
import {
  closedToken,
  limitedToken,
  someTokens,
  tokensResponse,
} from './runner-tokens-fixtures.ts';
import { answers, tokenSources } from './runner-tokens-story.ts';
import {
  RUNNERS_NOW,
  RUNNERS_ORIGIN,
  closedRunner,
  inheritingRunner,
  limitedRunner,
  onlineRunner,
  removeAnswer,
  runnersLoaderOf,
  runnersResponse,
} from './runners-fixtures.ts';
import { RunnersPage } from './RunnersPage.tsx';

const ALL_TOKENS = [...someTokens, limitedToken, closedToken];
const runners = [onlineRunner, limitedRunner, inheritingRunner, closedRunner];

function freshArgs() {
  return {
    loadRunners: fn(runnersLoaderOf(runnersResponse(runners))),
    removeRunner: removeAnswer({ status: 'removed' }),
    tokens: tokenSources(async () => tokensResponse(ALL_TOKENS)),
    manager: true,
    origin: RUNNERS_ORIGIN,
    now: RUNNERS_NOW,
    copy: () => Promise.resolve(),
  };
}

const meta = {
  component: RunnersPage,
  args: freshArgs(),
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/runners']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof RunnersPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function edit(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  const button = await canvas.findByRole('button', {
    name: `Edit projects of ${name}`,
  });
  await userEvent.click(button);
  return {
    button,
    dialog: await canvas.findByRole('dialog', { name: `Projects of ${name}` }),
  };
}

export const TablesWithProjects: Story = {
  name: 'Projects on the runner cards and in the tokens table',
  args: freshArgs(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole('list', { name: 'Runners' });
    await expect(within(list).getByText('alpha, gamma')).toBeVisible();
    await expect(within(list).getAllByText('Own choice')).toHaveLength(2);
    const tokens = await canvas.findByRole('table', { name: 'Runner tokens' });
    await expect(within(tokens).getByText('alpha, Beta')).toBeVisible();
    await expect(within(tokens).getByText('None')).toBeVisible();
    await expect(
      within(tokens).getByRole('button', { name: 'Edit projects of limited' }),
    ).toBeVisible();
  },
};

export const EditRunnerProjects: Story = {
  name: 'Save the projects of a runner',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const { button, dialog } = await edit(canvasElement, 'fleet-2');
    await expect(
      within(dialog).getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Selected projects');
    await userEvent.click(await within(dialog).findByLabelText('Beta'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.tokens?.saveRunnerProjects).toHaveBeenCalledWith(
        8,
        [1, 2, 3],
      ),
    );
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await waitFor(() => expect(button).toHaveFocus());
  },
};

export const SameAsItsToken: Story = {
  name: 'A runner of a token stored without a choice of its own',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const { dialog } = await edit(canvasElement, 'fleet-3');
    await expect(
      within(dialog).getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Same as its token');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.tokens?.saveRunnerProjects).toHaveBeenCalledWith(9, null),
    );
  },
};

export const ConnectionRunner: Story = {
  name: 'A runner of a CLI connection sends null for All projects',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const { dialog } = await edit(canvasElement, 'build-box');
    const select = within(dialog).getByRole('combobox', { name: 'Projects' });
    await expect(select).toHaveTextContent('All projects');
    await userEvent.click(select);
    await expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['All projects', 'Selected projects']);
    await userEvent.click(
      within(dialog).getByRole('option', { name: 'All projects' }),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.tokens?.saveRunnerProjects).toHaveBeenCalledWith(4, null),
    );
  },
};

export const StoredEmptySelection: Story = {
  name: 'A stored empty selection opens on Selected projects',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const { dialog } = await edit(canvasElement, 'closed-vm');
    await expect(
      within(dialog).getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Selected projects');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await expect(
      await within(dialog).findByText('Select at least one project'),
    ).toBeVisible();
    await expect(args.tokens?.saveRunnerProjects).not.toHaveBeenCalled();
  },
};

export const ReloadKeepsChecks: Story = {
  name: 'A reload while the dialog is open keeps the checks',
  args: {
    ...freshArgs(),
    loadRunners: fn(runnersLoaderOf(runnersResponse(runners))),
  },
  play: async ({ canvasElement, args }) => {
    const { dialog } = await edit(canvasElement, 'fleet-2');
    await userEvent.click(await within(dialog).findByLabelText('alpha'));
    await expect(within(dialog).getByLabelText('alpha')).not.toBeChecked();
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(1));
    await userEvent.click(within(dialog).getByLabelText('Beta'));
    await expect(within(dialog).getByLabelText('alpha')).not.toBeChecked();
    await expect(within(dialog).getByLabelText('Beta')).toBeChecked();
    await expect(within(dialog).getByLabelText('gamma')).toBeChecked();
  },
};

export const RunnerGone: Story = {
  name: 'A 404 keeps the dialog and reloads both lists',
  args: {
    ...freshArgs(),
    tokens: {
      ...freshArgs().tokens,
      saveRunnerProjects: fn(
        saveAnswer({
          status: 'failed',
          message: 'Runner not found',
          gone: true,
        }),
      ),
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const { dialog } = await edit(canvasElement, 'fleet-2');
    await userEvent.click(await within(dialog).findByLabelText('alpha'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await expect(
      await within(dialog).findByText('Runner not found'),
    ).toBeVisible();
    await expect(within(dialog).getByLabelText('alpha')).not.toBeChecked();
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(args.tokens?.loadTokens).toHaveBeenCalledTimes(2),
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
  },
};

export const EditTokenProjects: Story = {
  name: 'Save the projects of a token',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const { button, dialog } = await edit(canvasElement, 'limited');
    await expect(
      within(dialog).getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Selected projects');
    await expect(await within(dialog).findByLabelText('Beta')).toBeChecked();
    await userEvent.click(within(dialog).getByLabelText('Beta'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.tokens?.saveTokenProjects).toHaveBeenCalledWith(6, [1]),
    );
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(args.loadRunners).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button).toHaveFocus());
  },
};

export const TokenAllProjects: Story = {
  name: 'A token on all projects',
  args: freshArgs(),
  play: async ({ canvasElement, args }) => {
    const { dialog } = await edit(canvasElement, 'spare');
    await expect(
      within(dialog).getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('All projects');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(args.tokens?.saveTokenProjects).toHaveBeenCalledWith(5, 'all'),
    );
  },
};

export const OpenerGone: Story = {
  name: 'Focus when the opening button is gone as the dialog closes',
  args: {
    ...freshArgs(),
    tokens: {
      ...tokenSources(
        answers(
          tokensResponse(ALL_TOKENS),
          tokensResponse(ALL_TOKENS.filter(({ name }) => name !== 'nightly')),
        ),
      ),
      saveTokenProjects: fn(
        saveAnswer({
          status: 'failed',
          message: 'Runner token not found',
          gone: true,
        }),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const { dialog } = await edit(canvasElement, 'nightly');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await expect(
      await within(dialog).findByText('Runner token not found'),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole('button', {
          name: 'Revoke spare',
        }),
      ).toHaveFocus(),
    );
  },
};

export const ProjectsNotLoaded: Story = {
  name: 'The projects cannot be loaded for a runner',
  args: {
    ...freshArgs(),
    tokens: {
      ...tokenSources(),
      loadProjects: fn(projectsLoaderOf({ status: 'failed' })),
    },
  },
  play: async ({ canvasElement }) => {
    const { dialog } = await edit(canvasElement, 'fleet-2');
    await expect(
      await within(dialog).findByText('Could not load the projects.'),
    ).toBeVisible();
    await expect(
      within(dialog).getByRole('button', { name: 'Save' }),
    ).toBeDisabled();
  },
};
