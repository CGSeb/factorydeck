import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, within } from 'storybook/test';
import {
  exportFeature,
  featureLoaderOf,
  reviewFeature,
} from './feature-detail-fixtures.ts';
import { FeaturePage } from './FeaturePage.tsx';
import { IN_REVIEW_PERIODS } from './stage-period-fixtures.ts';
import { storyGate } from './story-gate.ts';

function routed(fallback: string): Decorator {
  return (Story, { parameters }) => {
    const entry: unknown = parameters['entry'];
    return (
      <MemoryRouter
        initialEntries={[typeof entry === 'string' ? entry : fallback]}
      >
        <Routes>
          <Route path="/features/:reference" element={<Story />} />
        </Routes>
      </MemoryRouter>
    );
  };
}

const meta = {
  title: 'FeaturePage/Layout',
  component: FeaturePage,
  args: { loadFeature: featureLoaderOf() },
  decorators: [
    routed('/features/52?project=%2Fhome%2Fdev%2Fexample-app&period=all'),
  ],
} satisfies Meta<typeof FeaturePage>;

export default meta;

type Story = StoryObj<typeof meta>;

const STORY_NOW = new Date('2026-12-01T12:00:00.000Z');

export const MergedStrip: Story = {
  name: 'Merged, strip without dates, pulse on the live step',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Export button (#52)' });
    const strip = canvas.getByRole('list', { name: 'Stage of the issue' });
    await expect(
      [...strip.querySelectorAll('li')].map((item) => item.dataset['tone']),
    ).toEqual(['stage', 'stage', 'stage', 'stage', 'stage']);
    await expect(
      strip.querySelector('[aria-current="step"]'),
    ).toHaveTextContent(/^Merged$/);
    await expect(
      [...canvasElement.querySelectorAll('.fd-timeline-marker')].map((marker) =>
        marker.classList.contains('fd-pulse'),
      ),
    ).toEqual([false, false, false, true, false]);
  },
};

export const InReviewStrip: Story = {
  name: 'In review, strip with dates',
  args: {
    now: STORY_NOW,
    loadFeature: featureLoaderOf([
      { ...reviewFeature, stagePeriods: IN_REVIEW_PERIODS },
    ]),
  },
  parameters: {
    entry: '/features/61?project=%2Fhome%2Fdev%2Fexample-app&period=all',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Keyboard shortcuts (#61)' });
    const strip = canvas.getByRole('list', { name: 'Stage of the issue' });
    await expect(
      within(strip)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Backlog',
      'Ready17 – 18 Nov',
      'Working18 – 19 Nov',
      'In reviewsince 19 Nov',
      'Merged',
    ]);
    await expect(
      strip.querySelector('[aria-current="step"]'),
    ).toHaveTextContent(/^In review/);
    await expect(
      canvasElement.querySelector('.fd-timeline-marker.fd-pulse'),
    ).not.toBeNull();
  },
};

export const ClosedWithoutMerge: Story = {
  name: 'Closed without merge',
  args: {
    loadFeature: featureLoaderOf([
      {
        ...exportFeature,
        detail: exportFeature.detail && {
          ...exportFeature.detail,
          outcome: { stage: 'closed', report: null, reworked: false },
        },
      },
    ]),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: 'Export button (#52)' });
    await expect(canvas.getByText('Closed without merge')).toBeVisible();
    await expect(
      canvas.queryByRole('list', { name: 'Stage of the issue' }),
    ).toBeNull();
  },
};

export const Loading: Story = {
  name: 'First-load skeleton',
  args: { loadFeature: () => new Promise(() => undefined) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = canvas.getByRole('link', { name: '← Features' });
    await expect(back).toHaveAttribute(
      'href',
      '/features?period=all&project=%2Fhome%2Fdev%2Fexample-app',
    );
    await expect(back.parentElement).toHaveClass('fd-issue-page');
    await expect(
      canvas.getByRole('heading', { level: 1, name: '#52' }),
    ).toBeVisible();
    await expect(
      canvas.getByRole('group', { name: 'Period' }),
    ).toBeInTheDocument();
    const skeletons = canvas.getAllByRole('status', { name: 'Loading' });
    await expect(skeletons).toHaveLength(3);
    await expect(
      canvasElement.querySelectorAll('.fd-stage-strip-shape'),
    ).toHaveLength(5);
    await expect(
      canvasElement.querySelectorAll('.fd-timeline-skeleton-step'),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelectorAll('.fd-aside .fd-skeleton-card'),
    ).toHaveLength(3);
    await expect(
      canvasElement.querySelector('.fd-aside .fd-skeleton-bar'),
    ).not.toBeNull();
    await expect(
      canvas.queryByRole('list', { name: 'Stage of the issue' }),
    ).toBeNull();
    await expect(canvas.queryByText('Loading…')).toBeNull();
  },
};

const firstLoadGate = storyGate();

export const FirstLoadThenData: Story = {
  name: 'First load, then the data',
  args: {
    loadFeature: (key, filters) => {
      firstLoadGate.close();
      return firstLoadGate.passed().then(() => featureLoaderOf()(key, filters));
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const back = canvas.getByRole('link', { name: '← Features' });
    const href = back.getAttribute('href');
    firstLoadGate.open();
    await canvas.findByRole('heading', { name: 'Export button (#52)' });
    const loaded = canvas.getByRole('link', {
      name: '← Example App features',
    });
    await expect(loaded).toHaveAttribute('href', href);
    await expect(loaded.parentElement).toHaveClass('fd-issue-page');
    await expect(loaded.nextElementSibling).toHaveClass('fd-page-header');
    await expect(canvas.queryAllByRole('status', { name: 'Loading' })).toEqual(
      [],
    );
    const strip = canvas.getByRole('list', { name: 'Stage of the issue' });
    await expect(strip.closest('.fd-page-header')).not.toBeNull();
    await expect(
      within(strip).getByText('Merged').closest('li'),
    ).toHaveAttribute('aria-current', 'step');
  },
};
