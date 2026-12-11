import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactElement, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import {
  SWITCH_OPTION,
  SlidingSwitch,
  type SwitchTone,
} from './SlidingSwitch.tsx';
import { reducedMotionFrame } from './story-motion.ts';

const SHORT = ['All', 'Features', 'Bugs'];
const MANY = Array.from({ length: 12 }, (_, index) => `Run ${index + 1}`);

function Demo({
  options,
  first,
  tone,
}: {
  options: readonly string[];
  first: number;
  tone: SwitchTone;
}): ReactElement {
  const [chosen, setChosen] = useState(first);
  return (
    <SlidingSwitch
      label="Demo"
      count={options.length}
      index={chosen}
      tone={tone}
    >
      {options.map((option, index) => (
        <button
          key={option}
          type="button"
          className={SWITCH_OPTION}
          aria-pressed={index === chosen}
          onClick={() => {
            setChosen(index);
          }}
        >
          {option}
        </button>
      ))}
    </SlidingSwitch>
  );
}

const meta = {
  component: Demo,
  args: { options: SHORT, first: 0, tone: 'neutral' },
} satisfies Meta<typeof Demo>;

export default meta;

type Story = StoryObj<typeof meta>;

function track(canvasElement: HTMLElement): HTMLElement {
  const found = canvasElement.querySelector<HTMLElement>('.fd-switch-track');
  if (found === null) throw new Error('No track');
  return found;
}

function thumbIndex(canvasElement: HTMLElement): string {
  return track(canvasElement).style.getPropertyValue('--fd-switch-index');
}

export const Neutral: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('group', { name: 'Demo' }),
    ).toBeVisible();
    await expect(
      track(canvasElement).style.getPropertyValue('--fd-switch-count'),
    ).toBe('3');
    await expect(thumbIndex(canvasElement)).toBe('0');
    await expect(
      canvasElement.querySelector('.fd-switch-thumb'),
    ).toHaveAttribute('aria-hidden', 'true');
  },
};

export const Accent: Story = {
  args: { tone: 'accent', first: 1 },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('.fd-switch')).toHaveAttribute(
      'data-tone',
      'accent',
    );
    await expect(thumbIndex(canvasElement)).toBe('1');
  },
};

export const NothingChosen: Story = {
  args: { first: -1 },
  play: async ({ canvasElement }) => {
    await expect(
      canvasElement.querySelector('.fd-switch-thumb'),
    ).toHaveAttribute('data-shown', 'false');
  },
};

export const Moving: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Bugs' }),
    );
    await expect(thumbIndex(canvasElement)).toBe('2');
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Features' }),
    );
    await expect(thumbIndex(canvasElement)).toBe('1');
  },
};

export const Overflowing: Story = {
  args: { options: MANY, first: 10 },
  decorators: [
    (Story) => (
      <div style={{ width: 240 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('button')).toHaveLength(12);
    await expect(thumbIndex(canvasElement)).toBe('10');
  },
};

export const Dark: Story = {
  args: { tone: 'accent', first: 2 },
  globals: { theme: 'dark' },
};

export const DarkNeutral: Story = {
  args: { first: 1 },
  globals: { theme: 'dark' },
};

export const ReducedMotion: Story = {
  decorators: [reducedMotionFrame],
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Bugs' }),
    );
    await expect(thumbIndex(canvasElement)).toBe('2');
  },
};
