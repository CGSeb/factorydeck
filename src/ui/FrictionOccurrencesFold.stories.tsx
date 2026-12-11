import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  MotionTimerContext,
  heldMotionTimer,
} from './components/motion-timer.ts';
import { surfaceFrame } from './components/story-frame.ts';
import { LATEST_OCCURRENCES } from './FrictionOccurrences.tsx';
import { frictionStats } from './frictions-fixtures.ts';
import { tablesRouter } from './frictions-story.ts';
import { FrictionTables } from './FrictionTables.tsx';
import { occurrencesLoaderOf, outputLoaderOf } from './occurrence-fixtures.ts';

const meta = {
  title: 'Frictions/FrictionOccurrencesFold',
  component: FrictionTables,
  decorators: [surfaceFrame, tablesRouter],
  args: {
    stats: frictionStats,
    kind: undefined,
    scope: { project: '/work/app', period: '30d' },
    filters: { period: '30d', project: '/work/app', kind: undefined },
    loadOccurrences: occurrencesLoaderOf(),
    loadOutput: outputLoaderOf(),
  },
} satisfies Meta<typeof FrictionTables>;

export default meta;

type Story = StoryObj<typeof meta>;

function toggle(canvasElement: HTMLElement, label: string): HTMLElement {
  return within(canvasElement).getByRole('button', {
    name: `Show occurrences of ${label}`,
  });
}

async function openGit(canvasElement: HTMLElement): Promise<HTMLElement> {
  const table = within(canvasElement).getByRole('table', {
    name: 'Failed commands',
  });
  await userEvent.click(toggle(table, 'git'));
  await within(table).findByRole('heading', { name: LATEST_OCCURRENCES });
  return table;
}

const foldTimer = heldMotionTimer();

export const FoldsClosed: Story = {
  name: 'Occurrences fold closed before they leave',
  decorators: [
    (Story) => (
      <MotionTimerContext.Provider value={foldTimer.timer}>
        <Story />
      </MotionTimerContext.Provider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const table = await openGit(canvasElement);
    const panel = table.querySelector('.fd-occurrences');
    await expect(panel).toHaveAttribute('data-fold', 'opening');
    await userEvent.click(toggle(table, 'git'));
    await expect(toggle(table, 'git')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const closing = table.querySelector('.fd-occurrences');
    await expect(closing).toHaveAttribute('data-fold', 'closing');
    await expect(closing).toHaveAttribute('aria-hidden', 'true');
    foldTimer.release();
    await waitFor(async () => {
      await expect(table.querySelector('.fd-occurrences')).toBeNull();
    });
  },
};
