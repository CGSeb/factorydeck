import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useRef } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { SelectList } from './SelectList.tsx';
import { type SelectOption, useSelect } from './select-state.ts';
import { surfaceFrame } from './story-frame.ts';

const OPTIONS: readonly SelectOption<string>[] = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second', disabled: true },
  { value: 'c', label: 'Third' },
];

function Listed({ onChange }: { onChange: () => void }): ReactElement {
  const select = useSelect(OPTIONS, 'a', onChange, { initiallyOpen: true });
  const list = useRef<HTMLUListElement>(null);
  return (
    <SelectList
      select={select}
      options={OPTIONS}
      listRef={list}
      style={{ position: 'static' }}
      labelProps={{ 'aria-label': 'Order' }}
    />
  );
}

const meta = {
  title: 'Components/SelectList',
  component: Listed,
  decorators: [surfaceFrame],
  args: { onChange: fn() },
} satisfies Meta<typeof Listed>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithADisabledOption: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const disabled = canvas.getByRole('option', { name: 'Second' });
    await expect(disabled).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(disabled);
    await expect(args.onChange).not.toHaveBeenCalled();
    await expect(canvas.getByRole('listbox')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('option', { name: 'Third' }));
    await expect(args.onChange).toHaveBeenCalledWith('c');
  },
};
