import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useId, useState } from 'react';
import { expect, within } from 'storybook/test';
import '../setup-page.css';
import { Select } from './Select.tsx';
import { surfaceFrame } from './story-frame.ts';

const ROLES = [
  { value: 'dev', label: 'Dev' },
  { value: 'manager', label: 'Manager' },
] as const;

const EMAIL_ERROR = 'Give an email address.';
const ROLE_ERROR = 'Choose a role.';

function Fields({ refused }: { refused: boolean }): ReactElement {
  const id = useId();
  const [role, setRole] = useState<'dev' | 'manager'>('dev');
  return (
    <div style={{ display: 'grid', gap: 'var(--fd-space-3)', maxWidth: 360 }}>
      <div className="fd-setup-field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input
          id={`${id}-email`}
          type="email"
          defaultValue={refused ? 'sam' : 'sam@example.test'}
          aria-invalid={refused ? true : undefined}
          aria-describedby={refused ? `${id}-email-error` : undefined}
        />
        <p id={`${id}-email-error`} className="fd-setup-error" role="alert">
          {refused ? EMAIL_ERROR : undefined}
        </p>
      </div>
      <div className="fd-setup-field">
        <label htmlFor={`${id}-role`}>Role</label>
        <Select
          id={`${id}-role`}
          size="field"
          value={role}
          options={ROLES}
          invalid={refused}
          describedBy={refused ? `${id}-role-error` : undefined}
          onChange={setRole}
        />
        <p id={`${id}-role-error`} className="fd-setup-error" role="alert">
          {refused ? ROLE_ERROR : undefined}
        </p>
      </div>
    </div>
  );
}

const meta = {
  title: 'Components/Fields',
  component: Fields,
  decorators: [surfaceFrame],
  args: { refused: false },
} satisfies Meta<typeof Fields>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Valid: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('textbox', { name: 'Email' }),
    ).not.toHaveAttribute('aria-invalid');
    await expect(
      canvas.getByRole('combobox', { name: 'Role' }),
    ).not.toHaveAttribute('aria-invalid', 'true');
  },
};

export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const email = canvas.getByRole('textbox', { name: 'Email' });
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription(EMAIL_ERROR);
    const role = canvas.getByRole('combobox', { name: 'Role' });
    await expect(role).toHaveAttribute('aria-invalid', 'true');
    await expect(role).toHaveAccessibleDescription(ROLE_ERROR);
  },
};

export const ValidDark: Story = {
  globals: { theme: 'dark' },
};

export const RefusedDark: Story = {
  args: { refused: true },
  globals: { theme: 'dark' },
};
