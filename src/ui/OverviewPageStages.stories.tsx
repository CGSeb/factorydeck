import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, mocked, userEvent, waitFor, within } from 'storybook/test';
import { featuresLoaderOf } from './feature-fixtures.ts';
import type { LoadFeatures } from './features-api.ts';
import { OverviewPage } from './OverviewPage.tsx';
import { bugBoardFeatures } from './overview-fixtures.ts';
import {
  address,
  findStrip,
  headerCard,
  overviewArgs,
  overviewRouter,
  rowTitles,
  showStage,
  stageButton,
  stagePanel,
} from './overview-story.ts';
import { type StoryGate, storyGate } from './story-gate.ts';

function heldLoader(gate: StoryGate): LoadFeatures {
  gate.close();
  const answer = featuresLoaderOf(bugBoardFeatures, true);
  let calls = 0;
  return fn<LoadFeatures>(async (...args) => {
    calls += 1;
    if (calls > 1) await gate.passed();
    return answer(...args);
  });
}

const meta = {
  title: 'OverviewPage/Stages',
  component: OverviewPage,
  args: {
    ...overviewArgs,
    loadFeatures: featuresLoaderOf(bugBoardFeatures, true),
  },
  decorators: [overviewRouter],
} satisfies Meta<typeof OverviewPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function hint(canvasElement: HTMLElement): Element | null {
  return stagePanel(canvasElement).querySelector('.fd-overview-stage-hint');
}

function line(canvasElement: HTMLElement): Element | null {
  return canvasElement.querySelector('.fd-page-header .fd-reload-line');
}

function busy(canvasElement: HTMLElement): Element[] {
  return [...headerCard(canvasElement).querySelectorAll('[aria-busy="true"]')];
}

export const StripInTheHeader: Story = {
  name: 'Strip and list inside the header card',
  play: async ({ canvasElement }) => {
    const strip = await findStrip(canvasElement);
    const header = headerCard(canvasElement);
    await expect(header).toContainElement(strip);
    await expect(header).toContainElement(stagePanel(canvasElement));
    await expect(header).toHaveAttribute('data-sticky', 'false');
    const row = header.querySelector('.fd-page-header-row');
    await expect(row?.compareDocumentPosition(strip) ?? 0).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const needs = within(canvasElement).getByRole('heading', {
      name: /^Your move · \d+$/,
    });
    await expect(header).not.toContainElement(needs);
  },
};

export const PressingSendsNoRequest: Story = {
  name: 'Pressing a stage sends no request',
  args: {
    loadFeatures: fn<LoadFeatures>(featuresLoaderOf(bugBoardFeatures, true)),
  },
  parameters: { entry: '/?period=7d&kind=feature' },
  play: async ({ canvasElement, args }) => {
    await findStrip(canvasElement);
    await waitFor(() =>
      expect(stageButton(canvasElement, 'Merged')).toHaveAccessibleName(
        'Merged, 1 issue',
      ),
    );
    const calls = mocked(args.loadFeatures).mock.calls.length;
    const merged = await showStage(canvasElement, 'Merged');
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=7d&kind=feature&stage=merged',
    );
    await expect(rowTitles(merged)).toEqual(['#45 Config loader']);
    await expect(line(canvasElement)).toBeNull();
    await expect(busy(canvasElement)).toHaveLength(0);
    await expect(mocked(args.loadFeatures).mock.calls.length).toBe(calls);
  },
};

export const RunningJobsHint: Story = {
  name: 'Working hint from the sidebar count',
  parameters: {
    entry: '/?period=7d&stage=working',
    runningJobs: { running: 3 },
  },
  play: async ({ canvasElement }) => {
    await findStrip(canvasElement);
    await expect(hint(canvasElement)).toHaveTextContent(/^3 jobs running now$/);
  },
};

export const RunningJobsOfAnotherProject: Story = {
  name: 'Working hint empty while the count is another project’s',
  parameters: {
    entry: '/?period=7d&project=demo&stage=working',
    runningJobs: { running: 3 },
  },
  play: async ({ canvasElement }) => {
    await findStrip(canvasElement);
    await expect(hint(canvasElement)).toBeInTheDocument();
    await expect(hint(canvasElement)).toHaveTextContent(/^$/);
  },
};

const periodGate = storyGate();

export const PeriodChangeVeilsTheRows: Story = {
  name: 'A period change veils only the rows',
  args: { loadFeatures: heldLoader(periodGate) },
  parameters: { entry: '/?period=7d&stage=in-review' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: '#61 Bulk import' });
    await userEvent.click(canvas.getByRole('button', { name: 'Last 30 days' }));
    await expect(address(canvasElement)).toHaveTextContent(
      '/?period=30d&stage=in-review',
    );
    await expect(line(canvasElement)).toHaveAttribute('aria-hidden', 'true');
    const veiled = busy(canvasElement);
    await expect(veiled).toHaveLength(1);
    await expect(veiled[0]).toContainElement(
      canvas.getByRole('link', { name: '#61 Bulk import' }),
    );
    for (const kept of [
      await findStrip(canvasElement),
      canvas.getByRole('heading', { level: 2, name: 'In review' }),
      canvas.getByRole('group', { name: 'Kind' }),
    ]) {
      await expect(veiled[0]).not.toContainElement(kept);
    }
    await userEvent.click(stageButton(canvasElement, 'Working'));
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Working' }),
    ).toBeVisible();
    periodGate.open();
    await waitFor(() => expect(line(canvasElement)).toBeNull());
    await expect(busy(canvasElement)).toHaveLength(0);
  },
};
