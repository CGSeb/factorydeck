import type { Decorator } from '@storybook/react-vite';
import { type CSSProperties, createElement } from 'react';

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
