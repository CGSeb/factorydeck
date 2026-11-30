import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { ADD, ADD_PROJECT_TITLE } from './AddProjectDialog.tsx';
import { App } from './App.tsx';
import { loaders } from './app-fixtures.ts';
import type { LoadMe } from './auth-api.ts';
import { factoryResponse } from './factory-fixtures.ts';
import { optionsOf } from './project-fixtures.ts';
import type { AddProject } from './projects-api.ts';
import {
  addedProject,
  projectsLoaderOf,
  projectsResponse,
} from './projects-list-fixtures.ts';
import { memoryDataRouter } from './story-router.ts';

const loadMe: LoadMe = () =>
  Promise.resolve({
    status: 'account',
    account: {
      id: 1,
      email: 'ada@example.test',
      name: 'Ada',
      role: 'manager',
    },
  });

function NewInstance(): ReactElement {
  const [instance] = useState(() => {
    let added = false;
    const addProject: AddProject = () => {
      added = true;
      return Promise.resolve({ status: 'added', project: addedProject });
    };
    return {
      addProject,
      loadFactory: () =>
        Promise.resolve(
          factoryResponse(
            [],
            false,
            added ? optionsOf(['/home/dev/example-app']) : [],
          ),
        ),
    };
  });
  return (
    <App
      {...loaders}
      loadMe={loadMe}
      loadProjects={projectsLoaderOf(projectsResponse([]))}
      addProject={instance.addProject}
      loadFactory={instance.loadFactory}
    />
  );
}

const meta = {
  component: App,
  args: loaders,
  decorators: [
    (Story) => memoryDataRouter('/', [{ path: '*', element: <Story /> }]),
  ],
} satisfies Meta<typeof App>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AddingTheFirstProjectMovesTheWelcomeOn: Story = {
  render: () => <NewInstance />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Add your first project' });
    await userEvent.click(canvas.getByRole('link', { name: 'Add a project' }));
    await userEvent.click(
      await canvas.findByRole('button', { name: ADD_PROJECT_TITLE }),
    );
    await userEvent.type(
      canvas.getByRole('textbox', { name: 'Git remote' }),
      'git@github.com:owner/repo.git',
    );
    await userEvent.click(
      within(canvas.getByRole('dialog')).getByRole('button', { name: ADD }),
    );
    await userEvent.click(canvas.getByRole('link', { name: 'Overview' }));
    await expect(
      await canvas.findByRole('heading', { name: 'Connect your machine' }),
    ).toBeVisible();
    await expect(canvas.queryByRole('combobox')).toBeNull();
  },
};
