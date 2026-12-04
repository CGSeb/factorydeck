import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { Select } from './components/Select.tsx';
import { surfaceFrame } from './components/story-frame.ts';
import './setup-page.css';
import './projects.css';

const OPTIONS = [
  { value: 'github', label: 'GitHub' },
  { value: 'gitlab', label: 'GitLab' },
];

function Field({
  error,
  disabled,
  defaultOpen,
}: {
  error?: string;
  disabled?: boolean;
  defaultOpen?: boolean;
}): ReactElement {
  const [value, setValue] = useState('github');
  return (
    <div className="fd-setup-field" style={{ maxWidth: 360 }}>
      <label htmlFor="host">Host</label>
      <Select
        id="host"
        size="field"
        value={value}
        options={OPTIONS}
        invalid={error !== undefined}
        describedBy={error === undefined ? undefined : 'host-error'}
        disabled={disabled}
        defaultOpen={defaultOpen}
        onChange={setValue}
      />
      <p id="host-error" className="fd-setup-error" role="alert">
        {error}
      </p>
    </div>
  );
}

function Cell({ defaultOpen }: { defaultOpen?: boolean }): ReactElement {
  const [value, setValue] = useState('branch');
  return (
    <div className="fd-table-scroll" style={{ maxWidth: 360 }}>
      <table className="fd-rules-table">
        <tbody>
          <tr>
            <td className="fd-rule-cell">
              <Select
                size="cell"
                ariaLabel="From of rule 1"
                value={value}
                options={[
                  { value: 'branch', label: 'branch' },
                  { value: 'title', label: 'title' },
                ]}
                defaultOpen={defaultOpen}
                onChange={setValue}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const meta = {
  title: 'Components/Select in a form',
  component: Field,
  decorators: [surfaceFrame],
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

export const FormClosed: Story = {
  play: async ({ canvasElement }) => {
    const host = within(canvasElement).getByRole('combobox', { name: 'Host' });
    await expect(host).toHaveTextContent('GitHub');
    await expect(host).toHaveAttribute('aria-expanded', 'false');
  },
};

export const FormOpen: Story = {
  args: { defaultOpen: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('combobox', { name: 'Host' }),
    ).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(canvas.getByRole('option', { name: 'GitLab' }));
    await expect(canvas.getByRole('combobox')).toHaveTextContent('GitLab');
  },
};

export const FormInvalid: Story = {
  args: { error: 'Choose a host' },
  play: async ({ canvasElement }) => {
    const host = within(canvasElement).getByRole('combobox', { name: 'Host' });
    await expect(host).toHaveAttribute('aria-invalid', 'true');
    await expect(host).toHaveAccessibleDescription('Choose a host');
  },
};

export const FormDisabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    const host = within(canvasElement).getByRole('combobox', { name: 'Host' });
    await expect(host).toBeDisabled();
    await userEvent.click(host);
    await expect(host).toHaveAttribute('aria-expanded', 'false');
  },
};

export const TableCell: Story = {
  render: () => <Cell />,
  play: async ({ canvasElement }) => {
    const from = within(canvasElement).getByRole('combobox', {
      name: 'From of rule 1',
    });
    await userEvent.click(from);
    await userEvent.click(
      within(canvasElement).getByRole('option', { name: 'title' }),
    );
    await expect(from).toHaveAttribute('data-value', 'title');
  },
};

export const TableCellOpen: Story = {
  render: () => <Cell defaultOpen />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('listbox', { name: 'From of rule 1' }),
    ).toBeVisible();
  },
};
