import type { Decorator } from '@storybook/react-vite';
import {
  type ReactElement,
  type ReactNode,
  createElement,
  useState,
} from 'react';
import { expect, userEvent, within } from 'storybook/test';

export const CHANGE_DATA = 'Change data';

export const LIGHT = { theme: 'light' };
export const DARK = { theme: 'dark' };

const REDUCED_CSS = `[data-reduced-motion]{--fd-motion-appear:0ms;--fd-motion-stagger:0ms;--fd-motion-press:0ms}[data-reduced-motion] .fd-grow,[data-reduced-motion] .fd-grow-up{animation:none}`;

export function DataChange({
  before,
  after,
}: {
  before: ReactNode;
  after: ReactNode;
}): ReactElement {
  const [changed, setChanged] = useState(false);
  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--fd-space-3)',
      },
    },
    createElement(
      'button',
      {
        type: 'button',
        style: { alignSelf: 'flex-start' },
        onClick: () => {
          setChanged((value) => !value);
        },
      },
      CHANGE_DATA,
    ),
    changed ? after : before,
  );
}

export const reducedMotionFrame: Decorator = (Story) =>
  createElement(
    'div',
    { 'data-reduced-motion': '' },
    createElement('style', null, REDUCED_CSS),
    createElement(Story),
  );

function marks(canvasElement: HTMLElement, selector: string): HTMLElement[] {
  return [...canvasElement.querySelectorAll<HTMLElement>(selector)];
}

export async function expectGrows(
  canvasElement: HTMLElement,
  selector: string,
  className: 'fd-grow' | 'fd-grow-up',
  staggered: boolean,
): Promise<void> {
  const found = marks(canvasElement, selector);
  await expect(found.length).toBeGreaterThan(0);
  for (const [index, mark] of found.entries()) {
    await expect(mark).toHaveClass(className);
    if (staggered) {
      await expect(mark.style.animationDelay).toBe(
        `calc(${String(Math.min(index, 8))} * var(--fd-motion-stagger))`,
      );
    }
  }
}

export interface EaseCheck {
  selector: string;
  property: 'width' | 'height' | 'flex' | 'left';
  transitioned?: string;
  changed: readonly number[];
  unchanged: readonly number[];
}

function styleOf(mark: HTMLElement | undefined, property: string): string {
  return mark?.style.getPropertyValue(property) ?? '';
}

export async function expectEasesAfterChange(
  canvasElement: HTMLElement,
  { selector, property, transitioned, changed, unchanged }: EaseCheck,
): Promise<void> {
  const before = marks(canvasElement, selector);
  const sizes = before.map((mark) => styleOf(mark, property));
  await userEvent.click(
    within(canvasElement).getByRole('button', { name: CHANGE_DATA }),
  );
  const after = marks(canvasElement, selector);
  for (const index of [...changed, ...unchanged]) {
    await expect(after[index]).toBe(before[index]);
  }
  for (const index of changed) {
    await expect(styleOf(after[index], property)).not.toBe(sizes[index]);
    await expect(after[index]?.style.transition).toContain(
      `${transitioned ?? property} var(--fd-motion-appear) var(--fd-ease-appear)`,
    );
  }
  for (const index of unchanged) {
    await expect(styleOf(after[index], property)).toBe(sizes[index]);
  }
}

export interface GrowCheck {
  selector: string;
  className: 'fd-grow' | 'fd-grow-up';
  staggered: boolean;
}

export interface MotionCase {
  before: ReactNode;
  after: ReactNode;
  grow: GrowCheck;
  ease: EaseCheck;
}

interface Played {
  canvasElement: HTMLElement;
}

export interface MotionStory {
  name: string;
  globals: { theme: string };
  render: () => ReactElement;
  play: (context: Played) => Promise<void>;
}

function firstPaint(
  motion: MotionCase,
  name: string,
  globals: { theme: string },
): MotionStory {
  const { grow } = motion;
  return {
    name,
    globals,
    render: () => createElement('div', null, motion.before),
    play: async ({ canvasElement }) => {
      await expectGrows(
        canvasElement,
        grow.selector,
        grow.className,
        grow.staggered,
      );
    },
  };
}

function afterChange(
  motion: MotionCase,
  name: string,
  globals: { theme: string },
): MotionStory {
  return {
    name,
    globals,
    render: () =>
      createElement(DataChange, { before: motion.before, after: motion.after }),
    play: async ({ canvasElement }) => {
      await expectEasesAfterChange(canvasElement, motion.ease);
    },
  };
}

export function motionStories(motion: MotionCase): {
  firstPaintLight: MotionStory;
  firstPaintDark: MotionStory;
  afterChangeLight: MotionStory;
  afterChangeDark: MotionStory;
} {
  return {
    firstPaintLight: firstPaint(motion, 'First paint, light', LIGHT),
    firstPaintDark: firstPaint(motion, 'First paint, dark', DARK),
    afterChangeLight: afterChange(motion, 'After a data change, light', LIGHT),
    afterChangeDark: afterChange(motion, 'After a data change, dark', DARK),
  };
}
