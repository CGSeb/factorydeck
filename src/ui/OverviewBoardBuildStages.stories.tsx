import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { BuildIssue } from './build-api.ts';
import { buildingRow, queuedAnswer, readyRow } from './build-fixtures.ts';
import { featureList } from './feature-fixtures.ts';
import { OverviewBoard } from './OverviewBoard.tsx';
import { overviewRouter, showStage } from './overview-story.ts';
import { storyGate } from './story-gate.ts';

const meta = {
  title: 'OverviewBoard/Build across stages',
  component: OverviewBoard,
  decorators: [overviewRouter],
  args: {
    features: featureList([readyRow, buildingRow], null),
    filters: { period: '7d', project: undefined },
    kind: null,
    onKindChange: fn(),
    buildIssue: fn<BuildIssue>((key) => Promise.resolve(queuedAnswer(key))),
    onBuilt: fn(),
    now: new Date('2026-01-07T09:13:00.000Z'),
  },
} satisfies Meta<typeof OverviewBoard>;

export default meta;

type Story = StoryObj<typeof meta>;

function cardOf(canvasElement: HTMLElement, number: number): HTMLElement {
  const title = within(canvasElement).getByText(`#${String(number)}`);
  const card = title.closest('article');
  if (card === null) throw new Error(`No card for #${String(number)}`);
  return card;
}

const inFlight = storyGate();

export const BuildGoesOnAcrossStages: Story = {
  name: 'A Build in flight goes on while another stage is shown',
  args: {
    buildIssue: fn<BuildIssue>(async (key) => {
      await inFlight.passed();
      return queuedAnswer(key);
    }),
  },
  beforeEach: () => {
    inFlight.close();
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(cardOf(canvasElement, 60)).getByRole('button', {
        name: 'Build issue #60',
      }),
    );
    await expect(args.buildIssue).toHaveBeenCalledTimes(1);
    await showStage(canvasElement, 'Working');
    inFlight.open();
    await waitFor(() => expect(args.onBuilt).toHaveBeenCalledTimes(1));
    await showStage(canvasElement, 'Ready');
    await expect(
      await within(cardOf(canvasElement, 60)).findByRole('link', {
        name: 'Queued job of issue #60',
      }),
    ).toHaveAttribute('href', '/jobs/160');
    await expect(args.buildIssue).toHaveBeenCalledTimes(1);
  },
};
