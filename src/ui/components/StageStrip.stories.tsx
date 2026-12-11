import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { IssueStage } from '../../git-host/types.ts';
import type { StagePeriod } from '../../git-host/stage-periods.ts';
import { stripGroups } from '../stage-strip.ts';
import { StageStrip } from './StageStrip.tsx';

const NOW = new Date(2026, 11, 10, 15);

function at(month: number, day: number, year = 2026): string {
  return new Date(year, month - 1, day, 10).toISOString();
}

function groupsOf(
  stage: IssueStage,
  periods: readonly StagePeriod[] = [],
): ReturnType<typeof stripGroups> & object {
  const groups = stripGroups(stage, periods, NOW);
  if (groups === null) throw new Error(`No strip for ${stage}`);
  return groups;
}

const IN_REVIEW: StagePeriod[] = [
  { group: 'backlog', from: at(11, 28), until: at(11, 30) },
  { group: 'ready', from: at(11, 30), until: at(12, 3) },
  { group: 'working', from: at(12, 4), until: at(12, 5) },
  { group: 'in-review', from: at(12, 5), until: null },
];

const meta = {
  title: 'Components/StageStrip',
  component: StageStrip,
  args: { groups: groupsOf('in-review', IN_REVIEW) },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 900 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StageStrip>;

export default meta;

type Story = StoryObj<typeof meta>;

function items(canvasElement: HTMLElement): HTMLElement[] {
  return within(canvasElement).getAllByRole('listitem');
}

function tones(canvasElement: HTMLElement): (string | undefined)[] {
  return items(canvasElement).map((item) => item.dataset['tone']);
}

export const InReviewWithDates: Story = {
  name: 'In review, with dates',
  play: async ({ canvasElement }) => {
    const strip = within(canvasElement).getByRole('list', {
      name: 'Stage of the issue',
    });
    await expect(strip.tagName).toBe('OL');
    await expect(items(canvasElement).map((item) => item.textContent)).toEqual([
      'Backlog28 – 30 Nov',
      'Ready30 Nov – 3 Dec',
      'Working4 – 5 Dec',
      'In reviewsince 5 Dec',
      'Merged',
    ]);
    await expect(items(canvasElement)[3]).toHaveAttribute(
      'aria-current',
      'step',
    );
    await expect(tones(canvasElement)).toEqual([
      'stage',
      'stage',
      'stage',
      'stage',
      'neutral',
    ]);
  },
};

export const AtBacklog: Story = {
  name: 'At Backlog, without dates',
  args: { groups: groupsOf('needs-spec') },
  play: async ({ canvasElement }) => {
    await expect(items(canvasElement)[0]).toHaveAttribute(
      'aria-current',
      'step',
    );
    await expect(items(canvasElement)[0]).toHaveStyle({
      '--fd-stage-strip-bg': 'var(--fd-stage-backlog)',
    });
    await expect(tones(canvasElement)).toEqual([
      'stage',
      'neutral',
      'neutral',
      'neutral',
      'neutral',
    ]);
    await expect(items(canvasElement).map((item) => item.textContent)).toEqual([
      'Backlog',
      'Ready',
      'Working',
      'In review',
      'Merged',
    ]);
  },
};

export const AtReady: Story = {
  name: 'At Ready, started today',
  args: {
    groups: groupsOf('ready', [
      { group: 'backlog', from: at(12, 3), until: at(12, 10) },
      {
        group: 'ready',
        from: new Date(2026, 11, 10, 9).toISOString(),
        until: null,
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(items(canvasElement)[1]).toHaveTextContent(
      'Readysince 10 Dec',
    );
    await expect(items(canvasElement)[1]).toHaveAttribute(
      'aria-current',
      'step',
    );
  },
};

export const AtWorkingSentBack: Story = {
  name: 'At Working, sent back from In review',
  args: {
    groups: groupsOf('working', [
      { group: 'ready', from: at(12, 1), until: at(12, 1) },
      { group: 'working', from: at(12, 1), until: at(12, 2) },
      { group: 'in-review', from: at(12, 2), until: at(12, 4) },
      { group: 'working', from: at(12, 4), until: null },
    ]),
  },
  play: async ({ canvasElement }) => {
    const review = items(canvasElement)[3];
    await expect(review).toHaveTextContent('In review2 – 4 Dec');
    await expect(review).toHaveAttribute('data-tone', 'neutral');
    await expect(review).not.toHaveAttribute('aria-current');
    await expect(items(canvasElement)[2]).toHaveTextContent(
      'Workingsince 4 Dec',
    );
    await expect(items(canvasElement)[1]).toHaveTextContent('Ready1 Dec');
  },
};

export const Merged: Story = {
  name: 'Merged, across years',
  args: {
    groups: groupsOf('merged-by-person', [
      { group: 'ready', from: at(12, 28, 2025), until: at(1, 2) },
      { group: 'working', from: null, until: at(1, 4) },
      { group: 'merged', from: at(1, 6), until: null },
    ]),
  },
  play: async ({ canvasElement }) => {
    await expect(items(canvasElement).map((item) => item.textContent)).toEqual([
      'Backlog',
      'Ready28 Dec 2025 – 2 Jan',
      'Working',
      'In review',
      'Merged6 Jan',
    ]);
    await expect(tones(canvasElement)).toEqual([
      'stage',
      'stage',
      'stage',
      'stage',
      'stage',
    ]);
    await expect(items(canvasElement)[4]).toHaveAttribute(
      'aria-current',
      'step',
    );
  },
};

export const Narrow: Story = {
  name: 'At 375 px',
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 343 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(
      items(canvasElement).map(
        (item) => item.querySelector('strong')?.textContent,
      ),
    ).toEqual(['Backlog', 'Ready', 'Working', 'In review', 'Merged']);
  },
};
