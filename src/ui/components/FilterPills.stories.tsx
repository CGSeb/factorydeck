import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { type ReactElement, useState } from 'react';
import { FilterPills, type FilterPillsProps } from './FilterPills.tsx';

const meta = {
  component: FilterPills<string>,
  args: {
    label: 'Session state',
    value: 'all',
    options: [
      { value: 'all', label: 'All', count: 12 },
      {
        value: 'working',
        label: 'Working',
        count: 3,
        dot: 'var(--fd-stage-working)',
      },
      {
        value: 'waiting',
        label: 'Waiting for you',
        count: 1,
        dot: 'var(--fd-stage-review)',
      },
      {
        value: 'inactive',
        label: 'Inactive',
        count: 8,
        dot: 'var(--fd-stage-ready)',
      },
    ],
    onChange: fn(),
  },
} satisfies Meta<typeof FilterPills<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SessionStates: Story = {
  play: async ({ canvasElement, args }) => {
    const group = within(canvasElement).getByRole('group', {
      name: 'Session state',
    });
    const buttons = within(group).getAllByRole('button');
    await expect(buttons.map((button) => button.textContent)).toEqual([
      'All12',
      'Working3',
      'Waiting for you1',
      'Inactive8',
    ]);
    await expect(
      within(group).getAllByRole('button', { pressed: true }),
    ).toHaveLength(1);
    await userEvent.click(
      within(group).getByRole('button', { name: 'Working 3' }),
    );
    await expect(args.onChange).toHaveBeenCalledWith('working');
    await expect(args.onChange).toHaveBeenCalledOnce();
  },
};

export const WorkingSelected: Story = {
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('button', { pressed: true }),
    ).toHaveAccessibleName('Working 3');
  },
};

function thumbIndex(canvasElement: HTMLElement): string | undefined {
  return canvasElement
    .querySelector<HTMLElement>('.fd-switch-track')
    ?.style.getPropertyValue('--fd-switch-index');
}

function pressedText(canvasElement: HTMLElement): string | null | undefined {
  return within(canvasElement).queryByRole('button', { pressed: true })
    ?.textContent;
}

export const WorkingChosen: Story = {
  args: { value: 'working' },
  play: async ({ canvasElement }) => {
    await expect(pressedText(canvasElement)).toBe('Working3');
    await expect(thumbIndex(canvasElement)).toBe('1');
  },
};

export const WaitingChosen: Story = {
  args: { value: 'waiting' },
  play: async ({ canvasElement }) => {
    await expect(pressedText(canvasElement)).toBe('Waiting for you1');
    await expect(thumbIndex(canvasElement)).toBe('2');
  },
};

export const InactiveChosen: Story = {
  args: { value: 'inactive' },
  play: async ({ canvasElement }) => {
    await expect(pressedText(canvasElement)).toBe('Inactive8');
    await expect(thumbIndex(canvasElement)).toBe('3');
  },
};

function Controlled(props: FilterPillsProps<string>): ReactElement {
  const [value, setValue] = useState(props.value);
  return (
    <FilterPills
      {...props}
      value={value}
      onChange={(next) => {
        props.onChange(next);
        setValue(next);
      }}
    />
  );
}

export const MovingBeforeData: Story = {
  render: (args) => <Controlled {...args} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Inactive 8' }),
    );
    await expect(thumbIndex(canvasElement)).toBe('3');
  },
};

export const Overflowing: Story = {
  args: { value: 'inactive' },
  decorators: [
    (Story) => (
      <div style={{ width: 200 }}>
        <Story />
      </div>
    ),
  ],
};

export const WrappingPills: Story = {
  args: { variant: 'pills', label: 'Role', value: 'working' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-switch')).toBeNull();
    await expect(
      within(canvasElement).getByRole('group', { name: 'Role' }),
    ).toHaveClass('fd-pills');
  },
};

export const Dark: Story = {
  args: { value: 'waiting' },
  globals: { theme: 'dark' },
};
