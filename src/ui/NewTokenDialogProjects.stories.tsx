import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { NewTokenDialog } from './NewTokenDialog.tsx';
import {
  pendingProjects,
  projectsLoaderOf,
} from './runner-projects-fixtures.ts';
import {
  STORY_TOKEN,
  createAnswer,
  createdToken,
} from './runner-tokens-fixtures.ts';
import { RUNNERS_ORIGIN } from './runners-fixtures.ts';

const meta = {
  component: NewTokenDialog,
  args: {
    create: fn(createAnswer(createdToken())),
    loadProjects: fn(projectsLoaderOf()),
    onCreated: fn(),
    onClose: fn(),
    origin: RUNNERS_ORIGIN,
    copy: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof NewTokenDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

const NAME_ERROR = 'Name must be 1 to 60 characters';
const EMPTY_SELECTION = 'Select at least one project';

async function chooseSelected(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole('combobox', { name: 'Projects' }));
  await userEvent.click(
    canvas.getByRole('option', { name: 'Selected projects' }),
  );
}

export const ProjectsDefault: Story = {
  name: 'Projects default to All projects',
  args: { loadProjects: fn(projectsLoaderOf()) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('All projects');
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await waitFor(() => expect(args.loadProjects).toHaveBeenCalledTimes(1));
  },
};

export const CreatedWithSelection: Story = {
  name: 'Created with a selection of projects',
  args: { create: fn(createAnswer(createdToken())) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Name'), 'fleet');
    await chooseSelected(canvasElement);
    await userEvent.click(await canvas.findByLabelText('Beta'));
    await userEvent.click(canvas.getByLabelText('alpha'));
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(args.create).toHaveBeenCalledWith('fleet', [1, 2]),
    );
    await expect(await canvas.findByLabelText('Token')).toHaveValue(
      STORY_TOKEN,
    );
  },
};

export const NothingSelected: Story = {
  name: 'Empty selection refused without a request',
  args: { create: fn(createAnswer(createdToken())) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Name'), 'fleet');
    await chooseSelected(canvasElement);
    await canvas.findByLabelText('alpha');
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await expect(canvas.getByText(EMPTY_SELECTION)).toBeVisible();
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveFocus();
    await expect(args.create).not.toHaveBeenCalled();
  },
};

export const NameAndProjectsRefused: Story = {
  name: 'Invalid name and empty selection show both messages',
  args: { create: fn(createAnswer(createdToken())) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseSelected(canvasElement);
    await canvas.findByLabelText('alpha');
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await expect(canvas.getByText(NAME_ERROR)).toBeVisible();
    await expect(canvas.getByText(EMPTY_SELECTION)).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveFocus();
    await expect(args.create).not.toHaveBeenCalled();
  },
};

export const ProjectsRefusedByTheServer: Story = {
  name: 'A 400 on projects shows under the choice',
  args: {
    create: fn(
      createAnswer({
        status: 'invalid',
        message: 'Unknown project 2',
        field: 'projects',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Name'), 'fleet');
    await chooseSelected(canvasElement);
    await userEvent.click(await canvas.findByLabelText('Beta'));
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await expect(await canvas.findByText('Unknown project 2')).toBeVisible();
    await expect(canvas.getByLabelText('Beta')).toBeChecked();
    await expect(canvas.queryByText(NAME_ERROR)).toBeNull();
  },
};

export const NameRefusedByTheServer: Story = {
  name: 'Any other 400 shows under Name',
  args: {
    create: fn(
      createAnswer({
        status: 'invalid',
        message: 'A token named fleet exists',
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Name'), 'fleet');
    await userEvent.click(canvas.getByRole('button', { name: 'Create' }));
    await expect(
      await canvas.findByText('A token named fleet exists'),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveFocus();
  },
};

export const ProjectsLoading: Story = {
  args: { loadProjects: fn(pendingProjects()) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelected(canvasElement);
    await expect(canvas.getByText('Loading…')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Create' })).toBeDisabled();
  },
};

export const ProjectsNotLoaded: Story = {
  args: { loadProjects: fn(projectsLoaderOf({ status: 'failed' })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelected(canvasElement);
    await expect(
      await canvas.findByText('Could not load the projects.'),
    ).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Create' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('combobox', { name: 'Projects' }));
    await userEvent.click(canvas.getByRole('option', { name: 'All projects' }));
    await expect(canvas.getByRole('button', { name: 'Create' })).toBeEnabled();
  },
};

export const NoProject: Story = {
  name: 'No project in the team',
  args: { loadProjects: fn(projectsLoaderOf({ status: 'ok', projects: [] })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('No project in the team yet.'),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole('combobox', { name: 'Projects' }));
    await expect(
      canvas.getByRole('option', { name: 'Selected projects' }),
    ).toHaveAttribute('aria-disabled', 'true');
  },
};
