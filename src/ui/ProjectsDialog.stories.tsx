import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { DATABASE_UNREACHABLE, SERVER_UNREACHABLE } from './auth-api.ts';
import { ProjectsDialog } from './ProjectsDialog.tsx';
import {
  pendingProjects,
  pendingChosen,
  projectsLoaderOf,
  chosenAnswer,
} from './runner-projects-fixtures.ts';

function fresh() {
  return {
    load: fn(projectsLoaderOf()),
    save: fn(chosenAnswer()),
    onSaved: fn(),
    onGone: fn(),
    onClose: fn(),
  };
}

const meta = {
  component: ProjectsDialog,
  args: {
    name: 'build-fleet',
    modes: ['all', 'selected'],
    initial: { mode: 'all', ids: [] },
    ...fresh(),
  },
} satisfies Meta<typeof ProjectsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const EMPTY = 'Select at least one project';

async function pick(canvasElement: HTMLElement, label: string): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('combobox', { name: 'Projects' }));
  await userEvent.click(canvas.getByRole('option', { name: label }));
}

function save(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('button', { name: /^Sav/ });
}

export const OnAllProjects: Story = {
  args: fresh(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('dialog', { name: 'Projects of build-fleet' }),
    ).toBeVisible();
    const select = canvas.getByRole('combobox', { name: 'Projects' });
    await expect(select).toHaveTextContent('All projects');
    await waitFor(() => expect(select).toHaveFocus());
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(args.load).toHaveBeenCalledTimes(1);
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith('all'));
    await waitFor(() => expect(args.onSaved).toHaveBeenCalledTimes(1));
  },
};

export const SelectedProjects: Story = {
  args: { ...fresh(), initial: { mode: 'selected', ids: [3] } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Selected projects');
    const boxes = await canvas.findAllByRole('checkbox');
    await expect(
      boxes.map((box) => box.nextElementSibling?.textContent),
    ).toEqual(['alpha', 'Beta', 'gamma']);
    await expect(canvas.getByLabelText('gamma')).toBeChecked();
    await expect(canvas.getByLabelText('alpha')).not.toBeChecked();
    await expect(canvas.getByText('git.example.test/team/alpha')).toBeVisible();
    await userEvent.click(canvas.getByLabelText('alpha'));
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith([1, 3]));
    await waitFor(() => expect(args.onSaved).toHaveBeenCalledTimes(1));
  },
};

export const ChecksKeptAcrossOptions: Story = {
  name: 'Checks kept going to All projects and back',
  args: { ...fresh(), initial: { mode: 'selected', ids: [2] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByLabelText('gamma'));
    await pick(canvasElement, 'All projects');
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await pick(canvasElement, 'Selected projects');
    await expect(canvas.getByLabelText('Beta')).toBeChecked();
    await expect(canvas.getByLabelText('gamma')).toBeChecked();
  },
};

export const StoredProjectGone: Story = {
  name: 'A stored project missing from the list is dropped',
  args: { ...fresh(), initial: { mode: 'selected', ids: [2, 99] } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByLabelText('Beta')).toBeChecked();
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith([2]));
  },
};

export const NothingChecked: Story = {
  name: 'Empty selection refused without a request',
  args: { ...fresh(), initial: { mode: 'selected', ids: [] } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByLabelText('alpha');
    await userEvent.click(save(canvasElement));
    await expect(canvas.getByText(EMPTY)).toBeVisible();
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveAttribute('aria-invalid', 'true');
    await expect(args.save).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByLabelText('alpha'));
    await expect(canvas.queryByText(EMPTY)).toBeNull();
  },
};

export const RunnerOfAToken: Story = {
  name: 'Runner of a token',
  args: {
    ...fresh(),
    name: 'fleet-1',
    modes: ['same', 'all', 'selected'],
    initial: { mode: 'same', ids: [] },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: 'Projects' });
    await expect(select).toHaveTextContent('Same as its token');
    await userEvent.click(select);
    await expect(
      canvas.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Same as its token', 'All projects', 'Selected projects']);
    await userEvent.click(canvas.getByRole('option', { name: 'All projects' }));
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith('all'));
  },
};

export const Loading: Story = {
  args: {
    ...fresh(),
    initial: { mode: 'selected', ids: [1] },
    load: fn(pendingProjects()),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(save(canvasElement)).toBeDisabled();
    await pick(canvasElement, 'All projects');
    await expect(save(canvasElement)).toBeEnabled();
    await expect(args.save).not.toHaveBeenCalled();
  },
};

export const NotLoaded: Story = {
  name: 'Projects could not be loaded',
  args: {
    ...fresh(),
    initial: { mode: 'selected', ids: [1] },
    load: fn(projectsLoaderOf({ status: 'failed' })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Could not load the projects.'),
    ).toBeVisible();
    await expect(save(canvasElement)).toBeDisabled();
    await pick(canvasElement, 'All projects');
    await expect(canvas.queryByText('Could not load the projects.')).toBeNull();
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith('all'));
  },
};

export const NoProjectInTheTeam: Story = {
  args: {
    ...fresh(),
    initial: { mode: 'selected', ids: [] },
    load: fn(projectsLoaderOf({ status: 'ok', projects: [] })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('No project in the team yet.'),
    ).toBeVisible();
    await expect(save(canvasElement)).toBeDisabled();
    await userEvent.click(canvas.getByRole('combobox', { name: 'Projects' }));
    await expect(
      canvas.getByRole('option', { name: 'Selected projects' }),
    ).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(canvas.getByRole('option', { name: 'All projects' }));
    await expect(save(canvasElement)).toBeEnabled();
    await userEvent.click(save(canvasElement));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith('all'));
  },
};

export const Saving: Story = {
  args: { ...fresh(), save: fn(pendingChosen()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(save(canvasElement));
    await expect(
      await canvas.findByRole('button', { name: 'Saving…' }),
    ).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(
      canvasElement.querySelector('.fd-dialog-backdrop') ?? canvasElement,
    );
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};

export const Cancelled: Story = {
  args: fresh(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(args.onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    await expect(args.onClose).toHaveBeenCalledTimes(2);
  },
};

export const InvalidProjects: Story = {
  name: 'Refused with a 400 under the choice',
  args: {
    ...fresh(),
    initial: { mode: 'selected', ids: [1] },
    save: fn(chosenAnswer({ status: 'invalid', message: 'Unknown project 1' })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByLabelText('alpha');
    await userEvent.click(save(canvasElement));
    await expect(await canvas.findByText('Unknown project 1')).toBeVisible();
    await expect(canvas.getByLabelText('alpha')).toBeChecked();
    await expect(canvas.getByRole('dialog')).toBeVisible();
  },
};

export const Gone: Story = {
  name: 'Refused with a 404',
  args: {
    ...fresh(),
    save: fn(
      chosenAnswer({
        status: 'failed',
        message: 'Runner token not found',
        gone: true,
      }),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(save(canvasElement));
    await expect(
      await canvas.findByText('Runner token not found'),
    ).toBeVisible();
    await expect(args.onGone).toHaveBeenCalledTimes(1);
    await expect(canvas.getByRole('dialog')).toBeVisible();
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const Forbidden: Story = {
  name: 'Refused with a 403',
  args: {
    ...fresh(),
    save: fn(chosenAnswer({ status: 'failed', message: 'Managers only' })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(save(canvasElement));
    await expect(await canvas.findByText('Managers only')).toBeVisible();
    await expect(args.onGone).not.toHaveBeenCalled();
  },
};

export const DatabaseDown: Story = {
  args: {
    ...fresh(),
    save: fn(chosenAnswer({ status: 'failed', message: DATABASE_UNREACHABLE })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(save(canvasElement));
    await expect(
      await canvas.findByText('Database unreachable. Try again in a moment.'),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeEnabled();
  },
};

export const NoAnswer: Story = {
  args: {
    ...fresh(),
    save: fn(chosenAnswer({ status: 'failed', message: SERVER_UNREACHABLE })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(save(canvasElement));
    await expect(
      await canvas.findByText('Could not reach the server'),
    ).toBeVisible();
  },
};
