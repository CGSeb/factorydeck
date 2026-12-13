import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ProjectsTable } from './ProjectsTable.tsx';
import { someProjects } from './projects-list-fixtures.ts';

const meta = {
  component: ProjectsTable,
  args: { projects: someProjects, onRemove: fn() },
  decorators: [
    (Story) => (
      <MemoryRouter initialEntries={['/projects']}>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof ProjectsTable>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithRemove: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole('table', { name: 'Projects' });
    await expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Name', 'Remote', 'Git host', 'Slug', 'Added', 'Actions']);
    const [first] = someProjects;
    if (first === undefined) throw new Error('No project fixture');
    await userEvent.click(
      canvas.getByRole('button', { name: `Remove ${first.name}` }),
    );
    await expect(args.onRemove).toHaveBeenCalledWith(first);
  },
};

export const WithoutRemove: Story = {
  render: ({ projects }) => (
    <ProjectsTable projects={projects} onRemove={undefined} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: /^Remove/ })).toBeNull();
  },
};

export const AppProject: Story = {
  name: 'A project read through the GitHub App',
  args: {
    projects: someProjects.map((project) =>
      project.slug === 'website'
        ? { ...project, tokenSource: 'app' as const }
        : project,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByRole('link', { name: 'Website' }).closest('tr');
    await expect(row).toHaveTextContent('GitHub · GitHub App');
  },
};
