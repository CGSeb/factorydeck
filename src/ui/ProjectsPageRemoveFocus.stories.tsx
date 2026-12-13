import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { ADD_PROJECT_TITLE } from './AddProjectDialog.tsx';
import type {
  ListedProject,
  LoadProjects,
  ProjectsView,
  RemoveProject,
  RemoveProjectOutcome,
} from './projects-api.ts';
import {
  PROJECTS_NOW,
  addedProject,
  addingAnswer,
  projectsResponse,
  someProjects,
} from './projects-list-fixtures.ts';
import { ProjectsPage } from './ProjectsPage.tsx';
import { heldAfterFirst, nextTask, storyGate } from './story-gate.ts';

interface ProjectStore {
  projects: () => ListedProject[];
  loadProjects: LoadProjects;
  removeProject: RemoveProject;
  answer: (outcome: RemoveProjectOutcome) => void;
}

function projectStore(held = false): ProjectStore {
  let projects = [...someProjects];
  let answer: ((outcome: RemoveProjectOutcome) => void) | undefined;
  return {
    projects: () => projects,
    loadProjects: () => Promise.resolve(projectsResponse(projects)),
    removeProject: (project) =>
      new Promise<RemoveProjectOutcome>((resolve) => {
        answer = (outcome) => {
          if (outcome !== 'failed') {
            projects = projects.filter(({ id }) => id !== project.id);
          }
          resolve(outcome);
        };
        if (!held) answer('removed');
      }),
    answer: (outcome) => {
      answer?.(outcome);
    },
  };
}

const removed = projectStore();

const meta = {
  component: ProjectsPage,
  args: {
    loadProjects: removed.loadProjects,
    removeProject: fn(removed.removeProject),
    addProject: fn(addingAnswer({ status: 'added', project: addedProject })),
    now: PROJECTS_NOW,
  },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/projects']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof ProjectsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function names(canvasElement: HTMLElement): (string | null)[] {
  return [
    ...canvasElement.querySelectorAll('tbody tr:not([data-leaving]) th'),
  ].map((cell) => cell.textContent);
}

async function removeWithKeyboard(
  canvasElement: HTMLElement,
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  (await canvas.findByRole('button', { name: 'Remove Billing' })).focus();
  await userEvent.keyboard('{Enter}');
  const dialog = await canvas.findByRole('dialog', {
    name: 'Remove Billing?',
  });
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus(),
  );
  await userEvent.tab();
  await expect(
    within(dialog).getByRole('button', { name: 'Remove' }),
  ).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  return dialog;
}

async function cancelWhileRemoving(
  canvasElement: HTMLElement,
  dialog: HTMLElement,
): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await within(dialog).findByRole('button', { name: 'Removing…' });
  await userEvent.keyboard('{Escape}');
  await expect(canvas.queryByRole('dialog')).toBeNull();
  const remove = canvas.getByRole('button', { name: 'Remove Billing' });
  await expect(remove).toHaveFocus();
  return remove;
}

async function expectAddFocused(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull());
  await waitFor(() =>
    expect(
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
    ).toHaveFocus(),
  );
  await expect(names(canvasElement)).toEqual(['atlas', 'Website']);
}

export const FocusAfterRemoved: Story = {
  name: 'Remove focus: on 204 the focus goes to Add project',
  play: async ({ canvasElement }) => {
    await removeWithKeyboard(canvasElement);
    await expectAddFocused(canvasElement);
  },
};

const elsewhere = projectStore(true);

export const FocusStaysOnAnotherControl: Story = {
  name: 'Remove focus: answered while the focus is on another control, it stays there',
  args: {
    loadProjects: elsewhere.loadProjects,
    removeProject: fn(elsewhere.removeProject),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await cancelWhileRemoving(
      canvasElement,
      await removeWithKeyboard(canvasElement),
    );
    const other = canvas.getByRole('button', { name: 'Remove atlas' });
    other.focus();
    elsewhere.answer('removed');
    await waitFor(() =>
      expect(names(canvasElement)).toEqual(['atlas', 'Website']),
    );
    await nextTask();
    await expect(other).toHaveFocus();
  },
};

const inDialog = projectStore(true);

export const FocusStaysInAnotherDialog: Story = {
  name: 'Remove focus: answered while another dialog is open, the focus stays in it',
  args: {
    loadProjects: inDialog.loadProjects,
    removeProject: fn(inDialog.removeProject),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await cancelWhileRemoving(
      canvasElement,
      await removeWithKeyboard(canvasElement),
    );
    await userEvent.click(
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
    );
    const remote = await canvas.findByRole('textbox', { name: 'Git remote' });
    await waitFor(() => expect(remote).toHaveFocus());
    inDialog.answer('removed');
    await waitFor(() =>
      expect(names(canvasElement)).toEqual(['atlas', 'Website']),
    );
    await nextTask();
    await expect(remote).toHaveFocus();
  },
};

const noAdd = projectStore();

export const FocusWithoutAddButton: Story = {
  name: 'Remove focus: without Add project the focus moves nowhere',
  args: {
    loadProjects: noAdd.loadProjects,
    removeProject: fn(noAdd.removeProject),
  },
  render: ({ loadProjects, removeProject, now }) => (
    <ProjectsPage
      loadProjects={loadProjects}
      removeProject={removeProject}
      now={now}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await removeWithKeyboard(canvasElement);
    await waitFor(() =>
      expect(names(canvasElement)).toEqual(['atlas', 'Website']),
    );
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await nextTask();
    await expect(document.activeElement).toBe(document.body);
  },
};

const downGate = storyGate();

export const FocusWhenListUnreachable: Story = {
  name: 'Remove focus: when the list read again answers 503, the focus goes to the title',
  args: {
    loadProjects: fn(
      heldAfterFirst(downGate, (call): ProjectsView =>
        call === 1
          ? projectsResponse(someProjects)
          : { status: 'unreachable', refreshSeconds: 3600 },
      ),
    ),
    removeProject: fn(projectStore().removeProject),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await removeWithKeyboard(canvasElement);
    await expectAddFocused(canvasElement);
    downGate.open();
    await waitFor(() =>
      expect(
        canvas.getByRole('heading', { level: 1, name: 'Projects' }),
      ).toHaveFocus(),
    );
    await expect(
      canvas.getByRole('button', { name: ADD_PROJECT_TITLE }),
    ).toBeDisabled();
  },
};

const cancelledGate = storyGate();
const cancelled = projectStore(true);

export const FocusAfterCancelledNotFound: Story = {
  name: 'Remove focus: a cancelled removal answered 404 moves the focus to Add project when the row goes',
  args: {
    loadProjects: fn(
      heldAfterFirst(cancelledGate, () => ({
        ...projectsResponse(cancelled.projects()),
        refreshSeconds: 0,
      })),
    ),
    removeProject: fn(cancelled.removeProject),
  },
  play: async ({ canvasElement }) => {
    const remove = await cancelWhileRemoving(
      canvasElement,
      await removeWithKeyboard(canvasElement),
    );
    cancelled.answer('not-found');
    await nextTask();
    await expect(remove).toHaveFocus();
    await expect(names(canvasElement)).toEqual(['atlas', 'Billing', 'Website']);
    cancelledGate.open();
    await expectAddFocused(canvasElement);
  },
};

const openGate = storyGate();
const openNotFound = projectStore(true);

export const FocusAfterNotFoundInOpenDialog: Story = {
  name: 'Remove focus: a 404 with the dialog open keeps the focus in it until the dialog closes',
  args: {
    loadProjects: fn(
      heldAfterFirst(openGate, () => ({
        ...projectsResponse(openNotFound.projects()),
        refreshSeconds: 0,
      })),
    ),
    removeProject: fn(openNotFound.removeProject),
  },
  play: async ({ canvasElement }) => {
    const dialog = await removeWithKeyboard(canvasElement);
    openNotFound.answer('not-found');
    await expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Billing is no longer in FactoryDeck.',
    );
    const remove = within(dialog).getByRole('button', { name: 'Remove' });
    await expect(remove).toHaveFocus();
    openGate.open();
    await waitFor(() =>
      expect(names(canvasElement)).toEqual(['atlas', 'Website']),
    );
    await nextTask();
    await expect(dialog).toBeVisible();
    await expect(remove).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expectAddFocused(canvasElement);
  },
};
