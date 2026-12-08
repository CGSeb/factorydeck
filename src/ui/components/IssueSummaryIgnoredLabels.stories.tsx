import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { IGNORED_TITLE } from '../ignored-labels-fixtures.ts';
import { ROLE_SEGMENTS, countsOf } from './chart-fixtures.ts';
import { IssueSummary } from './IssueSummary.tsx';

const meta = {
  title: 'Components/IssueSummary/IgnoredLabels',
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
    orchestration: null,
    roles: ROLE_SEGMENTS,
    serenity: { score: 88, threshold: 80 },
    rounds: 2,
    pullRequest: null,
    checks: null,
    labels: [],
    reworked: false,
  },
} satisfies Meta<typeof IssueSummary>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithIgnoredLabels: Story = {
  name: 'With ignored labels beside labels',
  args: {
    pullRequest: null,
    checks: null,
    labels: ['Ready for agent'],
    ignoredLabels: ['Ready for agent', 'in progress'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const terms = [...canvasElement.querySelectorAll('dt')].map(
      (term) => term.textContent,
    );
    await expect(terms).toEqual(['Labels', 'Ignored labels', 'Reworked']);
    const value = canvas.getByText('Ignored labels').nextElementSibling;
    await expect(value).toHaveTextContent('Ready for agent, in progress');
    await expect(value?.querySelector('span')).toHaveAttribute(
      'title',
      IGNORED_TITLE,
    );
  },
};

export const IgnoredLabelsWithoutLabels: Story = {
  name: 'With ignored labels and no labels',
  args: {
    pullRequest: null,
    checks: null,
    labels: [],
    ignoredLabels: ['Ready for agent'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const terms = [...canvasElement.querySelectorAll('dt')].map(
      (term) => term.textContent,
    );
    await expect(terms).toEqual(['Ignored labels', 'Reworked']);
    const value = canvas.getByText('Ignored labels').nextElementSibling;
    await expect(value).toHaveTextContent('Ready for agent');
    await expect(value?.querySelector('span')).toHaveAttribute(
      'title',
      IGNORED_TITLE,
    );
  },
};

export const WithoutIgnoredLabels: Story = {
  name: 'Without ignored labels',
  args: { ignoredLabels: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByText('Ignored labels'),
    ).toBeNull();
  },
};
