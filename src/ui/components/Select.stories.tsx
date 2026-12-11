import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Select } from './Select.tsx';
import { surfaceFrame } from './story-frame.ts';
import { reducedMotionFrame } from './story-motion.ts';

const meta = {
  title: 'Components/Select',
  component: Select<string>,
  decorators: [surfaceFrame],
  args: {
    ariaLabel: 'Sort by',
    value: 'stage',
    options: [
      { value: 'stage', label: 'Stage' },
      { value: 'tokens', label: 'Tokens' },
      { value: 'activity', label: 'Last activity' },
    ],
    onChange: fn(),
  },
} satisfies Meta<typeof Select<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

function combobox(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('combobox', { name: 'Sort by' });
}

export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await expect(trigger).toHaveTextContent('Stage');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(within(canvasElement).queryByRole('listbox')).toBeNull();
  },
};

export const Open: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const list = within(canvasElement).getByRole('listbox', {
      name: 'Sort by',
    });
    await expect(
      within(list).getByRole('option', { selected: true }),
    ).toHaveTextContent('Stage');
    await expect(within(list).getAllByRole('option')).toHaveLength(3);
  },
};

export const ChosenWithThePointer: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(combobox(canvasElement));
    await userEvent.click(
      within(canvasElement).getByRole('option', { name: 'Tokens' }),
    );
    await expect(args.onChange).toHaveBeenCalledWith('tokens');
    await expect(within(canvasElement).queryByRole('listbox')).toBeNull();
  },
};

export const ChosenWithTheKeyboard: Story = {
  play: async ({ canvasElement, args }) => {
    const trigger = combobox(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const active = trigger.getAttribute('aria-activedescendant');
    await expect(active).not.toBeNull();
    await expect(document.getElementById(active ?? '')).toHaveTextContent(
      'Last activity',
    );
    await userEvent.keyboard('{Enter}');
    await expect(args.onChange).toHaveBeenCalledWith('activity');
    await expect(trigger).toHaveFocus();
  },
};

export const ClosedWithEscape: Story = {
  args: { onChange: fn() },
  play: async ({ canvasElement, args }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    await userEvent.keyboard('{ArrowDown}{Escape}');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

export const ClosedByAClickOutside: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    await userEvent.click(document.body);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};

export const DisabledOption: Story = {
  args: {
    onChange: fn(),
    options: [
      { value: 'stage', label: 'Stage' },
      { value: 'tokens', label: 'Tokens', disabled: true },
      { value: 'activity', label: 'Last activity' },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const trigger = combobox(canvasElement);
    trigger.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    const active = document.getElementById(
      trigger.getAttribute('aria-activedescendant') ?? '',
    );
    await expect(active).toHaveTextContent('Tokens');
    await expect(active).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Enter}');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(
      within(canvasElement).getByRole('option', { name: 'Tokens' }),
    );
    await expect(args.onChange).not.toHaveBeenCalled();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(args.onChange).toHaveBeenCalledWith('activity');
  },
};

export const DisabledCurrentValue: Story = {
  args: {
    value: 'tokens',
    options: [
      { value: 'stage', label: 'Stage' },
      { value: 'tokens', label: 'Tokens', disabled: true },
    ],
  },
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await expect(trigger).toHaveTextContent('Tokens');
    await userEvent.click(trigger);
    await expect(
      within(canvasElement).getByRole('option', { selected: true }),
    ).toHaveAttribute('aria-disabled', 'true');
  },
};

export const ClosedByAScroll: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    const list = within(canvasElement).getByRole('listbox');
    list.dispatchEvent(new Event('scroll'));
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    document.body.dispatchEvent(new Event('scroll'));
    await waitFor(() =>
      expect(trigger).toHaveAttribute('aria-expanded', 'false'),
    );
  },
};

export const ClosedByAResize: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    window.dispatchEvent(new Event('resize'));
    await waitFor(() =>
      expect(trigger).toHaveAttribute('aria-expanded', 'false'),
    );
  },
};

function placeTrigger(trigger: HTMLElement, top: number): void {
  Object.defineProperty(trigger, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(16, top, 160, 36),
  });
}

export const OpenBelow: Story = {
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    placeTrigger(trigger, 16);
    await userEvent.click(trigger);
    const list = within(canvasElement).getByRole('listbox', {
      name: 'Sort by',
    });
    await waitFor(() => expect(list).toHaveAttribute('data-side', 'below'));
  },
};

export const OpenAbove: Story = {
  decorators: [
    (Story) => (
      <div style={{ position: 'fixed', bottom: 16, left: 16 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    placeTrigger(trigger, window.innerHeight - 52);
    await userEvent.click(trigger);
    const list = within(canvasElement).getByRole('listbox', {
      name: 'Sort by',
    });
    await waitFor(() => expect(list).toHaveAttribute('data-side', 'above'));
  },
};

export const OpenDark: Story = {
  globals: { theme: 'dark' },
  play: async ({ canvasElement }) => {
    await userEvent.click(combobox(canvasElement));
    await expect(
      within(canvasElement).getByRole('listbox', { name: 'Sort by' }),
    ).toBeVisible();
  },
};

export const ChosenAtThePress: Story = {
  play: async ({ canvasElement, args }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    await userEvent.click(
      within(canvasElement).getByRole('option', { name: 'Last activity' }),
    );
    await expect(args.onChange).toHaveBeenCalledWith('activity');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(within(canvasElement).queryByRole('listbox')).toBeNull();
  },
};

export const ReducedMotion: Story = {
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement }) => {
    const trigger = combobox(canvasElement);
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('.fd-select-list')).toHaveLength(0),
    );
  },
};
