import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { storyGate, heldAfterFirst } from './story-gate.ts';
import {
  jobStatsLoaderOf,
  jobStatsOf,
  jobStatsResponse,
  quietJobStats,
  smallSampleJobStats,
} from './stats-job-fixtures.ts';
import { jobsRouter } from './stats-story.ts';
import { StatsJobsPage } from './StatsJobsPage.tsx';

const meta = {
  title: 'StatsPage/Jobs view',
  component: StatsJobsPage,
  decorators: [jobsRouter],
  args: { now: new Date('2026-03-18T12:00:00Z') },
} satisfies Meta<typeof StatsJobsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

function figure(canvasElement: HTMLElement, label: string): HTMLElement {
  const found = [
    ...canvasElement.querySelectorAll<HTMLElement>('.fd-stats-figures > div'),
  ].find((item) => item.textContent.startsWith(label));
  if (found === undefined) throw new Error(`No figure ${label}`);
  return found;
}

function text(element: Element | null | undefined): string {
  return element?.textContent ?? '';
}

export const WithRuns: Story = {
  name: 'Figures, chart, causes and kinds',
  args: { loadJobStats: jobStatsLoaderOf() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Runs by week' });
    await expect(canvas.getByText('29 runs ended · 8 failed')).toBeVisible();
    const finished = figure(canvasElement, 'Finished runs');
    await expect(text(finished.querySelector('[data-value]'))).toBe('69%');
    await expect(text(finished.querySelector('[data-sample]'))).toBe(
      'n = 26 runs',
    );
    await expect(text(finished.querySelector('[data-change]'))).toContain(
      '19 pts',
    );
    const duration = figure(canvasElement, 'Run duration');
    await expect(text(duration.querySelector('[data-value]'))).toBe('21 min');
    await expect(text(duration.querySelector('[data-note]'))).toBe(
      'p90 1 h 02 min',
    );
    await expect(
      canvas.getByRole('button', { name: 'About Finished runs' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('img', { name: 'Runs by week' }),
    ).toBeVisible();
    await expect(
      [...canvasElement.querySelectorAll('[data-legend] li')].map(text),
    ).toEqual(['Finished', 'Failed', 'Cancelled']);
    const section = canvas
      .getByRole('heading', { name: 'Why runs fail' })
      .closest('section');
    await expect(
      [...(section?.querySelectorAll('li') ?? [])].map(
        (item) => item.textContent,
      ),
    ).toEqual([
      'Agent3 · 38%',
      'Repository2 · 25%',
      'Runner lost2 · 25%',
      'No output1 · 13%',
    ]);
    const table = canvas.getByRole('table', { name: 'By kind' });
    await expect(
      within(table)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ['Kind', 'Runs', 'Finished', 'Median duration'],
      ['build', '19', '71%', '30 min'],
      ['fix', '8', '63%', '15 min'],
      ['changes', '2', 'Not enough data', 'Not enough data'],
    ]);
  },
};

export const SmallSample: Story = {
  name: 'Small sample',
  args: { loadJobStats: jobStatsLoaderOf(smallSampleJobStats) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('4 runs ended · 2 failed');
    await expect(
      text(
        figure(canvasElement, 'Finished runs').querySelector('[data-value]'),
      ),
    ).toBe('—');
    await expect(
      text(
        figure(canvasElement, 'Run duration').querySelector('[data-sample]'),
      ),
    ).toBe('Not enough data');
    const section = canvas
      .getByRole('heading', { name: 'Why runs fail' })
      .closest('section');
    await expect(
      within(section ?? canvasElement).getByText('Not enough data'),
    ).toBeVisible();
    const table = canvas.getByRole('table', { name: 'By kind' });
    await expect(
      within(table)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['4', 'Not enough data', 'Not enough data']);
  },
};

export const NoRun: Story = {
  name: 'No run in the period',
  args: { loadJobStats: jobStatsLoaderOf(quietJobStats) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('No run ended in this period.');
    await expect(canvas.getByText('No run ended')).toBeVisible();
    await expect(canvas.queryByRole('table', { name: 'By kind' })).toBeNull();
  },
};

export const Loading: Story = {
  args: { loadJobStats: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText('Loading…');
  },
};

export const DatabaseUnreachable: Story = {
  args: {
    loadJobStats: () =>
      Promise.resolve({ status: 'unreachable', refreshSeconds: 3600 }),
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(
      'Database unreachable. Try again in a moment.',
    );
  },
};

const held = storyGate();

export const PeriodChange: Story = {
  name: 'The last figures stay while a period loads',
  args: {
    loadJobStats: fn(
      heldAfterFirst(held, (call) =>
        jobStatsResponse(call === 1 ? jobStatsOf() : smallSampleJobStats),
      ),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('29 runs ended · 8 failed');
    await userEvent.click(canvas.getByRole('button', { name: 'Last 7 days' }));
    await expect(canvas.getByText('29 runs ended · 8 failed')).toBeVisible();
    await expect(
      canvas.getByRole('heading', { name: 'Why runs fail' }),
    ).toBeVisible();
    held.open();
    await canvas.findByText('4 runs ended · 2 failed');
  },
};
