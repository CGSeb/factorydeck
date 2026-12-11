import type { Decorator } from '@storybook/react-vite';
import {
  type CSSProperties,
  type ReactNode,
  createElement,
  useEffect,
  useState,
} from 'react';
import { REDUCED_MOTION_QUERY } from '../design/motion.ts';
import { expect, waitFor } from 'storybook/test';
import { type HeldMotionTimer, MotionTimerContext } from './motion-timer.ts';

const STILL: CSSProperties = {
  ['--fd-motion-press' as string]: '0ms',
  ['--fd-motion-state' as string]: '0ms',
  ['--fd-motion-dialog-open' as string]: '0ms',
  ['--fd-motion-dialog-close' as string]: '0ms',
  ['--fd-motion-menu-open' as string]: '0ms',
  ['--fd-motion-menu-close' as string]: '0ms',
  ['--fd-motion-slide' as string]: '0ms',
  ['--fd-motion-swap' as string]: '0ms',
  ['--fd-press-scale' as string]: '1',
};

export const reducedMotionFrame: Decorator = (Story) =>
  createElement('div', { style: STILL }, createElement(Story));

export function heldMotionFrame(held: HeldMotionTimer): Decorator {
  return (Story) =>
    createElement(
      MotionTimerContext,
      { value: held.timer },
      createElement(Story),
    );
}

export async function settleMotion(
  held: HeldMotionTimer,
  canvasElement: HTMLElement,
): Promise<void> {
  held.release();
  await waitFor(() =>
    expect(canvasElement.querySelector('[data-fold]')).toBeNull(),
  );
}

function ReducedMotionQuery({ children }: { children: ReactNode }): ReactNode {
  const [original] = useState(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      matchMedia(query === REDUCED_MOTION_QUERY ? '(min-width: 0px)' : query);
    return matchMedia;
  });
  useEffect(
    () => () => {
      window.matchMedia = original;
    },
    [original],
  );
  return children;
}

export const reducedMotionQuery: Decorator = (Story) =>
  createElement(ReducedMotionQuery, null, createElement(Story));
