import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { ProjectGeneralSection } from './ProjectGeneralSection.tsx';
import { savingAnswer, someProjects } from './projects-list-fixtures.ts';

const [atlas] = someProjects;
if (atlas === undefined) throw new Error('No project fixture');

const renamed = { ...atlas, name: 'Atlas web' };

const meta = {
  component: ProjectGeneralSection,
  args: {
    project: atlas,
    saveProject: fn(savingAnswer({ status: 'saved', project: renamed })),
    onSaved: fn(),
  },
} satisfies Meta<typeof ProjectGeneralSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const General: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'General' }),
    ).toBeVisible();
    await expect(canvas.getByLabelText('Name')).toHaveValue(atlas.name);
    await expect(canvas.getByLabelText('Git remote')).toHaveValue(atlas.remote);
    await expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
  },
};

export const Saved: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, renamed.name);
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.onSaved).toHaveBeenCalledWith(renamed));
    await expect(args.saveProject).toHaveBeenCalledWith(atlas.id, {
      name: renamed.name,
    });
  },
};
