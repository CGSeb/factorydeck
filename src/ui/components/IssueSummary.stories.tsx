import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ORCHESTRATION_COLOR } from '../design/palette.ts';
import { ROLE_SEGMENTS, countsOf } from './chart-fixtures.ts';
import { IssueSummary } from './IssueSummary.tsx';
import { assignees } from './work-fixtures.ts';

const meta = {
  title: 'Components/IssueSummary',
  component: IssueSummary,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 360, fontSize: 'var(--fd-text-md)' }}>
        <Story />
      </div>
    ),
  ],
  args: {
    total: { counts: countsOf(10_000_000), costUsd: 25 },
    orchestration: {
      counts: countsOf(1_200_000),
      costUsd: 3,
      color: ORCHESTRATION_COLOR,
    },
    roles: [...ROLE_SEGMENTS].reverse(),
    serenity: { score: 88, threshold: 80 },
    rounds: 2,
    pullRequest: {
      number: 57,
      url: 'https://git.example.com/demo/pull/57',
      state: 'merged',
      draft: false,
    },
    checks: 'passing',
    labels: ['spec', 'agent:review'],
    reworked: false,
  },
} satisfies Meta<typeof IssueSummary>;

export default meta;

type Story = StoryObj<typeof meta>;

export const MergedAboveThreshold: Story = {
  name: 'Merged above threshold',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const blocks = canvasElement.querySelectorAll<HTMLElement>('.fd-aside > *');
    await expect(blocks).toHaveLength(3);
    await expect(blocks[0]).toHaveTextContent(
      /^Tokens10\.0M.*Serenity88Rounds2$/,
    );
    await expect(
      within(blocks[0] ?? canvasElement).getAllByRole('tooltip', {
        hidden: true,
      })[0]?.dataset.side,
    ).toBe('below');
    await expect(canvasElement).not.toHaveTextContent('of the tokens');
    await expect(blocks[1]).toHaveTextContent(/^Split by role/);
    await expect(
      canvas.getByRole('group', { name: 'Tokens by role' }),
    ).toBeInTheDocument();
    const legend = [
      ...canvasElement.querySelectorAll('.fd-summary-legend-item'),
    ].map((item) => item.textContent.replace(/\s+/g, ' '));
    await expect(legend.map((item) => item.split(/\d/)[0])).toEqual([
      'builder',
      'reviewer',
      'shipper',
      'spec checker',
      'Orchestration share',
    ]);
    await expect(legend.at(-1)).toMatch(/^Orchestration share1\.2M.* · 12%$/);
    await expect(canvas.getByText('Serenity').closest('div')).toHaveAttribute(
      'data-tone',
      'success',
    );
    await expect(blocks[0]?.querySelector('[data-below="true"]')).toBeNull();
    const terms = [...canvasElement.querySelectorAll('dt')].map(
      (term) => term.textContent,
    );
    await expect(terms).toEqual([
      'Pull request',
      'Checks',
      'Labels',
      'Reworked',
    ]);
    await expect(canvas.getByRole('link', { name: '#57' })).toHaveAttribute(
      'href',
      'https://git.example.com/demo/pull/57',
    );
    await expect(blocks[2]).toHaveTextContent(
      'Pull request#57 MergedChecksPassingLabelsspec, agent:reviewReworkedNo',
    );
  },
};

export const MergedByPersonBelowThreshold: Story = {
  name: 'Merged by a person below threshold',
  args: {
    serenity: { score: 64, threshold: 80 },
    rounds: 3,
    reworked: true,
  },
  play: async ({ canvasElement }) => {
    const figure = canvasElement.querySelector('[data-below="true"]');
    await expect(figure).toHaveTextContent(/^64$/);
    await expect(figure).toHaveClass('fd-summary-figure');
    const tile = figure?.closest('.fd-summary-tile');
    await expect(tile).toHaveAttribute('data-tone', 'warning');
    await expect(tile).toHaveTextContent(/^Serenity64below threshold$/);
    await expect(within(canvasElement).getByText('Yes')).toBeInTheDocument();
  },
};

export const InReviewWithoutReport: Story = {
  name: 'In review without report',
  args: {
    serenity: null,
    rounds: null,
    pullRequest: {
      number: 61,
      url: 'https://git.example.com/demo/pull/61',
      state: 'open',
      draft: false,
    },
    checks: 'pending',
    reworked: null,
    labels: [],
  },
  play: async ({ canvasElement }) => {
    const tiles = canvasElement.querySelectorAll('.fd-summary-tile');
    await expect(tiles[1]).toHaveTextContent(/^Serenity—$/);
    await expect(tiles[2]).toHaveTextContent(/^Rounds—$/);
    await expect(tiles[1]).not.toHaveAttribute('data-tone');
    const terms = [...canvasElement.querySelectorAll('dt')].map(
      (term) => term.textContent,
    );
    await expect(terms).toEqual(['Pull request', 'Checks']);
    await expect(canvasElement).toHaveTextContent('#61 Open');
  },
};

export const NoOrchestrationShare: Story = {
  name: 'No orchestration share',
  args: {
    orchestration: null,
    roles: ROLE_SEGMENTS,
    pullRequest: null,
    checks: null,
    labels: null,
    reworked: null,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).not.toHaveTextContent('Orchestration');
    await expect(canvasElement.querySelector('dl')).toBeNull();
    await expect(canvasElement.querySelectorAll('.fd-aside > *')).toHaveLength(
      2,
    );
  },
};

export const WithScorePath: Story = {
  name: 'With a score path',
  args: { serenity: { score: 88, threshold: 80, firstScore: 64 } },
  play: async ({ canvasElement }) => {
    const from = within(canvasElement).getByText('from 64');
    await expect(from).toHaveClass('fd-summary-from');
    await expect(from.closest('.fd-summary-tile')).toHaveTextContent(
      /^Serenity88from 64$/,
    );
  },
};

export const WithFrictions: Story = {
  name: 'With frictions',
  args: {
    frictions: {
      count: 7,
      href: '/frictions?period=7d&project=%2Fwork%2Fapp&issue=57',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: '7' })).toHaveAttribute(
      'href',
      '/frictions?period=7d&project=%2Fwork%2Fapp&issue=57',
    );
    await expect(canvas.getByText('Frictions')).toBeVisible();
  },
};

export const WithoutFriction: Story = {
  name: 'Without friction',
  args: {
    frictions: { count: 0, href: '/frictions?period=7d' },
    pullRequest: null,
    checks: null,
    labels: null,
    reworked: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('None')).toBeVisible();
    await expect(
      canvas.getByText('Frictions').nextElementSibling,
    ).toHaveTextContent('None');
    await expect(canvasElement.querySelector('.fd-summary-list a')).toBeNull();
  },
};

function termsOf(canvasElement: HTMLElement): (string | null)[] {
  return [...canvasElement.querySelectorAll('.fd-summary-list dt')].map(
    (term) => term.textContent,
  );
}

export const WithAssignees: Story = {
  name: 'With assignees',
  args: { assignees: assignees(4) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(termsOf(canvasElement)[0]).toBe('Assignees');
    await expect(
      canvas.getByText('Assignees').nextElementSibling,
    ).toHaveTextContent(
      /^Ada Example \(@ada\), @bob-the-very-long-login-of-a-builder, @Cyd, Dee Sample \(@dee\)$/,
    );
  },
};

export const WithoutAssignee: Story = {
  name: 'Without assignee',
  args: { assignees: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(termsOf(canvasElement)).toEqual([
      'Assignees',
      'Pull request',
      'Checks',
      'Labels',
      'Reworked',
    ]);
    await expect(
      canvas.getByText('Assignees').nextElementSibling,
    ).toHaveTextContent(/^None$/);
  },
};

export const AssigneesNotCollected: Story = {
  name: 'Assignees of an issue not collected',
  args: { assignees: null },
  play: async ({ canvasElement }) => {
    await expect(termsOf(canvasElement)).not.toContain('Assignees');
    await expect(termsOf(canvasElement)[0]).toBe('Pull request');
  },
};

export const WithoutCalls: Story = {
  name: 'Without calls in the period',
  args: {
    total: { counts: countsOf(0), costUsd: null },
    orchestration: null,
    roles: [],
    serenity: null,
    rounds: null,
    pullRequest: null,
    checks: null,
    labels: ['spec', 'agent:ready'],
    reworked: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole('group', { name: 'Tokens by role' }),
    ).toHaveTextContent(/^—$/);
    await expect(canvas.getByText('Tokens').closest('div')).toHaveTextContent(
      /^Tokens0/,
    );
    await expect(canvasElement.querySelector('.fd-summary-legend')).toBeNull();
    await expect(canvas.getByText('spec, agent:ready')).toBeVisible();
  },
};
