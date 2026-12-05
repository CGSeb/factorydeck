import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { RunnerProjectsDialog } from './RunnerProjectsDialog.tsx';
import { projectsLoaderOf, saveAnswer } from './runner-projects-fixtures.ts';
import {
  closedRunner,
  inheritingRunner,
  limitedRunner,
  onlineRunner,
} from './runners-fixtures.ts';

function fresh() {
  return {
    load: fn(projectsLoaderOf()),
    save: fn(saveAnswer()),
    onSaved: fn(),
    onGone: fn(),
    onClose: fn(),
  };
}

const meta = {
  component: RunnerProjectsDialog,
  args: { runner: onlineRunner, ...fresh() },
} satisfies Meta<typeof RunnerProjectsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ConnectionRunnerOnAllProjects: Story = {
  args: fresh(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: 'Projects' });
    await expect(select).toHaveTextContent('All projects');
    await userEvent.click(select);
    await expect(
      canvas.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['All projects', 'Selected projects']);
    await userEvent.click(canvas.getByRole('option', { name: 'All projects' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith(4, null));
  },
};

export const TokenRunnerWithoutChoice: Story = {
  args: { ...fresh(), runner: inheritingRunner },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Same as its token');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith(9, null));
  },
};

export const TokenRunnerWithAChoice: Story = {
  args: { ...fresh(), runner: limitedRunner },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByLabelText('alpha')).toBeChecked();
    await expect(canvas.getByLabelText('gamma')).toBeChecked();
    await userEvent.click(canvas.getByLabelText('alpha'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith(8, [3]));
  },
};

export const StoredEmptySelection: Story = {
  args: { ...fresh(), runner: closedRunner },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('Selected projects');
    await canvas.findByLabelText('alpha');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await expect(
      await canvas.findByText('Select at least one project'),
    ).toBeVisible();
    await expect(args.save).not.toHaveBeenCalled();
  },
};
