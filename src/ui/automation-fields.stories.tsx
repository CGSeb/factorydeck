import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { CheckField, TextField } from './automation-fields.tsx';

const meta = {
  component: TextField,
  args: {
    id: 'jobs',
    name: 'maxRunning',
    label: 'Jobs at once',
    hint: 'Default: 3',
    value: '',
    error: undefined,
    numeric: true,
    input: null,
    onChange: fn(),
  },
} satisfies Meta<typeof TextField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Text: Story = {
  name: 'Text field: its hint describes it',
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Jobs at once');
    await expect(field).toHaveAccessibleDescription('Default: 3');
    await userEvent.type(field, '4');
    await expect(args.onChange).toHaveBeenCalledWith('4');
  },
};

export const TextRefused: Story = {
  name: 'Text field: an error after its hint',
  args: {
    value: '40',
    error: 'Jobs at once must be a whole number from 1 to 32',
  },
  play: async ({ canvasElement }) => {
    const field = within(canvasElement).getByLabelText('Jobs at once');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveAccessibleDescription(
      'Default: 3 Jobs at once must be a whole number from 1 to 32',
    );
  },
};

export const Checkbox: Story = {
  name: 'Checkbox: its label on the right, and an error under it',
  render: () => (
    <CheckField
      id="build"
      label="Build ready features automatically"
      checked
      error="Must be true or false"
      input={null}
      onChange={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByLabelText(
      'Build ready features automatically',
    );
    await expect(box).toBeChecked();
    await expect(box).toHaveAccessibleDescription('Must be true or false');
  },
};
