import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { projectsLoaderOf, saveAnswer } from './runner-projects-fixtures.ts';
import { fleetToken, limitedToken } from './runner-tokens-fixtures.ts';
import { TokenProjectsDialog } from './TokenProjectsDialog.tsx';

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
  component: TokenProjectsDialog,
  args: { token: fleetToken, ...fresh() },
} satisfies Meta<typeof TokenProjectsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const TokenOnAllProjects: Story = {
  args: fresh(),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('dialog', { name: 'Projects of build-fleet' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('combobox', { name: 'Projects' }),
    ).toHaveTextContent('All projects');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith(3, 'all'));
    await waitFor(() => expect(args.onSaved).toHaveBeenCalledTimes(1));
  },
};

export const TokenOnSelectedProjects: Story = {
  args: { ...fresh(), token: limitedToken },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByLabelText('alpha')).toBeChecked();
    await expect(canvas.getByLabelText('Beta')).toBeChecked();
    await expect(canvas.getByLabelText('gamma')).not.toBeChecked();
    await userEvent.click(canvas.getByLabelText('gamma'));
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.save).toHaveBeenCalledWith(6, [1, 2, 3]));
  },
};
