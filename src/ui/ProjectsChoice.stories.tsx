import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ProjectsField } from './ProjectsChoice.tsx';
import {
  type InitialChoice,
  type ProjectsMode,
  useProjectsChoice,
} from './projects-choice-state.ts';
import type { LoadTeamProjects } from './runner-projects-api.ts';
import {
  pendingProjects,
  projectsLoaderOf,
  teamProjects,
} from './runner-projects-fixtures.ts';
import './setup-page.css';

function Field({
  load,
  initial,
  modes = ['all', 'selected'],
  sending = false,
}: {
  load: LoadTeamProjects;
  initial: InitialChoice;
  modes?: readonly ProjectsMode[];
  sending?: boolean;
}): ReactElement {
  const choice = useProjectsChoice(load, initial);
  return (
    <div style={{ maxWidth: 420 }}>
      <ProjectsField
        choice={choice}
        modes={modes}
        sending={sending}
        triggerRef={choice.trigger}
      />
    </div>
  );
}

const meta = {
  component: Field,
  args: { load: projectsLoaderOf(), initial: { mode: 'all', ids: [] } },
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AllProjects: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('All projects');
    await expect(canvas.queryByRole('checkbox')).toBeNull();
  },
};

export const Selection: Story = {
  args: { initial: { mode: 'selected', ids: [2] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByLabelText('Beta')).toBeChecked();
    await userEvent.click(canvas.getByLabelText('alpha'));
    await expect(canvas.getByLabelText('alpha')).toBeChecked();
    await expect(canvas.getByText('git.example.test/team/gamma')).toBeVisible();
  },
};

export const ManyProjects: Story = {
  name: 'The list scrolls past about 10 projects',
  args: {
    initial: { mode: 'selected', ids: [] },
    load: () =>
      Promise.resolve({
        status: 'ok',
        projects: Array.from({ length: 14 }, (_, index) => ({
          id: index + 1,
          name: `project-${String(index + 1)}`,
          remote: `git.example.test/team/project-${String(index + 1)}`,
        })),
      }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findAllByRole('checkbox')).toHaveLength(14);
    await expect(canvas.getByRole('group')).toBeVisible();
  },
};

export const Sending: Story = {
  args: { initial: { mode: 'selected', ids: [1] }, sending: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByLabelText('alpha')).toBeDisabled();
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toBeDisabled();
  },
};

export const Loading: Story = {
  args: { initial: { mode: 'selected', ids: [] }, load: pendingProjects() },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Loading…')).toBeVisible();
  },
};

export const Failed: Story = {
  args: {
    initial: { mode: 'selected', ids: [] },
    load: projectsLoaderOf({ status: 'failed' }),
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('Could not load the projects.'),
    ).toBeVisible();
  },
};

export const NoProject: Story = {
  args: { load: projectsLoaderOf({ status: 'ok', projects: [] }) },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText('No project in the team yet.'),
    ).toBeVisible();
  },
};

export const ProjectCount: Story = {
  args: { initial: { mode: 'selected', ids: [] } },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findAllByRole('checkbox'),
    ).toHaveLength(teamProjects.length);
  },
};
