import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EditProjectsButton } from './EditProjectsButton.tsx';

const meta = {
  component: EditProjectsButton,
  args: { name: 'build-fleet', onEdit: fn() },
} satisfies Meta<typeof EditProjectsButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', {
      name: 'Edit projects of build-fleet',
    });
    await expect(button).toHaveTextContent('Edit projects');
    await userEvent.click(button);
    await expect(args.onEdit).toHaveBeenCalledWith(button);
  },
};
