import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  type Mock,
  expect,
  fn,
  userEvent,
  waitFor,
  within,
} from 'storybook/test';
import { boardRow, readyRow, secondReadyRow } from './build-fixtures.ts';
import { WASH_CLASS } from './components/DataTable.tsx';
import { heldMotionTimer } from './components/motion-timer.ts';
import { heldMotionFrame } from './components/story-motion.ts';
import type { FeatureRow } from '../features/types.ts';
import { featureList, featuresResponse } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { FeaturesPage } from './FeaturesPage.tsx';
import { routed } from './features-story.ts';
import {
  type StoryGate,
  afterRefreshes,
  heldAfterFirst,
  storyGate,
} from './story-gate.ts';
import { titleText, titled } from './row-title.ts';

const BEFORE = [readyRow, secondReadyRow];
const AFTER = [
  boardRow(60, 'Export the board', 'working'),
  secondReadyRow,
  boardRow(69, 'Count the stages', 'ready'),
];

function refreshing(
  gate: StoryGate,
  answer: (call: number) => FeatureRow[],
): Mock<LoadFeatures> {
  return fn<LoadFeatures>(
    heldAfterFirst(gate, (call) => ({
      ...featuresResponse(featureList(answer(call))),
      refreshSeconds: call < 3 ? 0.001 : 3600,
    })),
  );
}

const meta = {
  title: 'FeaturesPage/Wash',
  component: FeaturesPage,
  args: {
    loadFeatures: fn<LoadFeatures>(() =>
      Promise.resolve(featuresResponse(featureList(BEFORE))),
    ),
  },
  decorators: [routed('/features?period=7d')],
} satisfies Meta<typeof FeaturesPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function rowOf(canvasElement: HTMLElement, name: string): HTMLElement | null {
  return within(canvasElement)
    .getByRole('rowheader', { name: titled(name) })
    .closest('tr');
}

function washed(canvasElement: HTMLElement): string[] {
  return [...canvasElement.querySelectorAll(`tr.${WASH_CLASS}`)].map((row) => {
    const header = row.querySelector('th');
    return header === null ? '' : titleText(header);
  });
}

async function loaded(canvasElement: HTMLElement): Promise<void> {
  await within(canvasElement).findByRole('rowheader', {
    name: titled('Sort the jobs (#61)'),
  });
}

const movedGate = storyGate();
const movedWash = heldMotionTimer();

export const NewAndMovedRowsWashed: Story = {
  args: {
    loadFeatures: refreshing(movedGate, (call) =>
      call === 1 ? BEFORE : AFTER,
    ),
  },
  decorators: [heldMotionFrame(movedWash)],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await expect(washed(canvasElement)).toEqual([]);
    movedGate.open();
    await within(canvasElement).findByRole('rowheader', {
      name: titled('Count the stages (#69)'),
    });
    await expect(rowOf(canvasElement, 'Export the board (#60)')).toHaveClass(
      WASH_CLASS,
    );
    await expect(rowOf(canvasElement, 'Count the stages (#69)')).toHaveClass(
      WASH_CLASS,
    );
    await expect(rowOf(canvasElement, 'Sort the jobs (#61)')).not.toHaveClass(
      WASH_CLASS,
    );
    await expect(rowOf(canvasElement, 'Total')).not.toHaveClass(WASH_CLASS);
    movedWash.release();
    await waitFor(() => expect(washed(canvasElement)).toEqual([]));
  },
};

const stillGate = storyGate();
const stillLoader = refreshing(stillGate, () => BEFORE);

export const RefreshChangesNothing: Story = {
  args: { loadFeatures: stillLoader },
  decorators: [heldMotionFrame(heldMotionTimer())],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    stillGate.open();
    await afterRefreshes([stillLoader], 1);
    await expect(washed(canvasElement)).toEqual([]);
  },
};

const periodGate = storyGate();

export const PeriodChangeWashesNothing: Story = {
  args: {
    loadFeatures: fn<LoadFeatures>(
      heldAfterFirst(periodGate, (call) =>
        featuresResponse(featureList(call === 1 ? BEFORE : AFTER)),
      ),
    ),
  },
  decorators: [heldMotionFrame(heldMotionTimer())],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await userEvent.click(
      within(canvasElement).getByRole('button', { name: 'Last 30 days' }),
    );
    periodGate.open();
    await within(canvasElement).findByRole('rowheader', {
      name: titled('Count the stages (#69)'),
    });
    await expect(washed(canvasElement)).toEqual([]);
  },
};
